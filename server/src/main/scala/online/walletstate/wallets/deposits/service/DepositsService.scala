package online.walletstate.wallets.deposits.service

import online.walletstate.wallets.api.SubjectId
import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.SqlErrors.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.time.WalletStateClock
import online.walletstate.common.values.{Tags, Zone}
import online.walletstate.wallets.accounts.domain.Account
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.{AccountId, AccountType, Amount, AssetId, EntryKind}
import online.walletstate.wallets.assets.service.AssetsService
import online.walletstate.wallets.assets.service.WalletAssetsService
import online.walletstate.wallets.deposits.db.*
import online.walletstate.wallets.deposits.domain.*
import online.walletstate.wallets.entries.domain.*
import online.walletstate.wallets.entries.service.EntriesService
import online.walletstate.wallets.management.service.WalletZones
import online.walletstate.wallets.subjects.domain.*
import online.walletstate.wallets.subjects.service.SubjectsService
import zio.*

import java.math.BigDecimal as JBigDecimal
import java.time.LocalDate
type RecordErrors = SubjectNotFound | DepositTermsNotFound | DepositPeriodNotFound | DepositAccrualNotDue | DepositAccrualRecorded |
  DepositRateMissing | DepositAccrualAmountsInvalid | EntryAccountRetired | EntryAssetNotEnabled | EntryAssetNotSupported | EntrySubjectRetired

type SetErrors = SubjectNotFound | DepositAccountInvalid | DepositReferenceInvalid | DepositRecordedPeriodsMoved

trait DepositsService {
  def get(subject: SubjectId): WalletIO[SubjectNotFound | DepositTermsNotFound, DepositTerms]
  def set(subject: SubjectId, data: DepositTermsData): WalletIO[SetErrors, DepositTerms]
  def remove(subject: SubjectId): WalletIO[SubjectNotFound | DepositTermsNotFound, Unit]
  def schedule(
      subject: SubjectId,
      until: Option[LocalDate]
  ): WalletIO[SubjectNotFound | DepositTermsNotFound, List[SchedulePeriod]]
  def record(subject: SubjectId, data: AccrualData): WalletIO[RecordErrors, SchedulePeriod]
  def overview: WalletIO[Nothing, List[DepositOverview]]

  /** The accounts of all deposit terms. Opens no transaction: it must run inside the caller's wallet transaction. */
  def accountsInTransaction: UIO[List[AccountId]]
}

final case class DepositsServiceLive(
    quill: WalletStateQuill,
    subjects: SubjectsService,
    accounts: AccountsService,
    walletAssets: WalletAssetsService,
    assets: AssetsService,
    entries: EntriesService,
    zones: WalletZones
) extends DepositsService,
      DepositsQueries {

  def get(subject: SubjectId): WalletIO[SubjectNotFound | DepositTermsNotFound, DepositTerms] =
    quill.inWallet(subjectOf(subject) *> termsOf(subject))

  def set(subject: SubjectId, data: DepositTermsData): WalletIO[SetErrors, DepositTerms] =
    for {
      ctx   <- ZIO.service[WalletContext]
      now   <- WalletStateClock.now
      terms <- quill.inWallet[Any, SetErrors, DepositTerms](
        for {
          found    <- subjectOf(subject)
          _        <- lockDeposit(subject).orDie
          existing <- termsRowOf(subject).orDie
          account  <- depositAccount(found, existing.map(_.accountId))
          _        <- checkReferences(account, data, existing.map(_.assetId))
          terms = DepositTerms.make(subject, account.id, data, now)
          _ <- keepsRecordedPeriods(terms)
          _ <- deleteTerms(subject).orDie
          _ <- insertTerms(TermsRows.of(ctx.wallet, terms)).catchAll(e =>
            if (e.isUniqueViolation || e.isForeignKeyViolation) ZIO.fail(DepositAccountInvalid(subject)) else ZIO.die(e)
          )
        } yield terms
      )
    } yield terms

  def remove(subject: SubjectId): WalletIO[SubjectNotFound | DepositTermsNotFound, Unit] =
    quill.inWallet(
      for {
        _ <- subjectOf(subject)
        _ <- lockDeposit(subject).orDie
        _ <- termsOf(subject)
        _ <- deleteTerms(subject).orDie
      } yield ()
    )

  def schedule(
      subject: SubjectId,
      until: Option[LocalDate]
  ): WalletIO[SubjectNotFound | DepositTermsNotFound, List[SchedulePeriod]] =
    quill.inWallet(
      for {
        _     <- subjectOf(subject)
        terms <- termsOf(subject)
        zone  <- zones.inTransaction
        today <- todayIn(zone)
        end = until.getOrElse(DepositSchedule.defaultUntil(terms, today))
        schedule <- if (end.isBefore(terms.openedOn)) ZIO.succeed(Nil) else scheduleOf(terms, zone, today, DepositSchedule.through(terms, end))
      } yield schedule
    )

  def record(subject: SubjectId, data: AccrualData): WalletIO[RecordErrors, SchedulePeriod] =
    for {
      ctx    <- ZIO.service[WalletContext]
      period <- quill.inWallet[WalletContext, RecordErrors, SchedulePeriod](
        for {
          _        <- subjectOf(subject)
          _        <- lockDeposit(subject).orDie
          locked   <- lockTermsRow(subject).orDie
          _        <- ZIO.fail(DepositTermsNotFound(subject)).unless(locked)
          terms    <- termsOf(subject)
          zone     <- zones.inTransaction
          today    <- todayIn(zone)
          scale    <- scaleOf(terms.asset)
          balances <- entries.dailyBalancesInTransaction(terms.account, terms.asset, zone)
          recorded <- recordedOf(terms)
          raw = DepositSchedule.through(terms, data.to)
          _ <- ZIO.fromOption(raw.find(_.to == data.to)).orElseFail(DepositPeriodNotFound(subject, data.to))
          _ <- ZIO.foreachDiscard(recorded.get(data.to))(r => ZIO.fail(DepositAccrualRecorded(data.to, r.entry)))
          _ <- ZIO.fail(DepositAccrualNotDue(data.to)).when(data.to.isAfter(today))
          computed = DepositSchedule.build(terms, scale, balances, recorded, today, raw).last
          gross <- ZIO
            .fromOption(data.gross.map(_.value.bigDecimal).orElse(computed.gross.map(_.value.bigDecimal)))
            .orElseFail(DepositRateMissing(data.to))
          taxes = data.taxes.map(_.map(_.value.bigDecimal)).getOrElse(DepositSchedule.taxesOf(terms, gross, scale))
          net   = DepositSchedule.netOf(gross, taxes)
          _     <- checkAmounts(terms, scale, gross, taxes, net)
          entry <- createEntry(entryOf(subject, terms, zone, data, gross, taxes, net))
          _     <- insertAccrual(DepositAccrual(ctx.wallet, subject, data.to, entry.id)).orDie
        } yield {
          val raw = DepositSchedule.through(terms, data.to).last
          SchedulePeriod(
            raw.from,
            raw.to,
            raw.termStart,
            PeriodStatus.Recorded,
            Some(total(gross)),
            Some(taxes.map(total)),
            Some(total(net)),
            Some(entry.id)
          )
        }
      )
    } yield period

  def accountsInTransaction: UIO[List[AccountId]] = termsAccounts.orDie

  def overview: WalletIO[Nothing, List[DepositOverview]] =
    quill.inWallet(
      for {
        zone     <- zones.inTransaction
        termRows <- allTermsRows.orDie
        rates    <- allRates.orDie
        taxes    <- allTaxes.orDie
        accruals <- allAccruals.orDie
        found    <- subjects.subjectsInTransaction(termRows.map(_.subjectId))
        written  <- entries.entriesInTransaction(accruals.map(_.entryId))
        bySubject = found.map(s => s.id -> s).toMap
        byEntry   = written.map(e => e.id -> e).toMap
        items <- ZIO.foreach(termRows.filter(r => bySubject.contains(r.subjectId))) { row =>
          val terms    = row.toTerms(rates.filter(_.subjectId == row.subjectId), taxes.filter(_.subjectId == row.subjectId))
          val recorded = accruals
            .filter(_.subjectId == row.subjectId)
            .flatMap(a => byEntry.get(a.entryId).map(e => a.periodTo -> DepositSchedule.recordedAmounts(terms, e)))
            .toMap
          for {
            today     <- todayIn(zone)
            scheduled <- scheduleOf(terms, zone, today, DepositSchedule.horizon(terms, today), recorded)
            position = DepositSchedule.position(terms, today)
          } yield DepositOverview(
            SubjectView.of(bySubject(row.subjectId)),
            terms,
            terms.rateOn(today),
            position.termStart,
            position.nextMaturity,
            position.matured,
            scheduled.find(_.status != PeriodStatus.Recorded).map(p => NextAccrual(p.to, p.net)),
            scheduled.filter(_.status == PeriodStatus.Due)
          )
        }
      } yield items.sortBy(i => (i.subject.name.value.toLowerCase, i.subject.id.toLong))
    )

  private def createEntry(
      data: EntryData
  ): ZIO[WalletContext, EntryAccountRetired | EntryAssetNotEnabled | EntryAssetNotSupported | EntrySubjectRetired, Entry] =
    entries.createInTransaction(data).catchAll {
      case e: EntryAccountRetired    => ZIO.fail(e)
      case e: EntryAssetNotEnabled   => ZIO.fail(e)
      case e: EntryAssetNotSupported => ZIO.fail(e)
      case e: EntrySubjectRetired    => ZIO.fail(e)
      case other                     => ZIO.die(new IllegalStateException(other.message))
    }

  private def checkAmounts(
      terms: DepositTerms,
      scale: Int,
      gross: JBigDecimal,
      taxes: List[JBigDecimal],
      net: JBigDecimal
  ): IO[DepositAccrualAmountsInvalid, Unit] = {
    def fine(value: JBigDecimal): Boolean = value.stripTrailingZeros.scale <= scale
    val invalid: Option[String]           =
      if (taxes.size != terms.taxes.size) Some("taxes")
      else if (!fine(gross)) Some("gross")
      else taxes.indexWhere(!fine(_)) match {
        case -1 => Option.when(net.signum <= 0)("gross")
        case i  => Some(s"taxes[$i]")
      }
    ZIO.foreachDiscard(invalid)(f => ZIO.fail(DepositAccrualAmountsInvalid(f)))
  }

  // Replacing terms must leave a period on every date an existing entry recorded.
  private def keepsRecordedPeriods(terms: DepositTerms): IO[DepositRecordedPeriodsMoved, Unit] =
    for {
      accruals <- accrualsOf(terms.subject).orDie
      dates = accruals.map(_.periodTo).sorted
      kept  = dates.lastOption.fold(Set.empty[LocalDate])(last => DepositSchedule.through(terms, last).map(_.to).toSet)
      moved = dates.filterNot(kept.contains)
      _ <- ZIO.fail(DepositRecordedPeriodsMoved(moved)).when(moved.nonEmpty)
    } yield ()

  private def total(value: JBigDecimal): Total = Total.unchecked(BigDecimal(value))

  private def subjectOf(id: SubjectId): IO[SubjectNotFound, Subject] =
    subjects.subjectsInTransaction(List(id)).map(_.headOption).someOrFail(SubjectNotFound(id))

  private def termsOf(subject: SubjectId): IO[DepositTermsNotFound, DepositTerms] =
    for {
      row   <- termsRowOf(subject).orDie.someOrFail(DepositTermsNotFound(subject))
      rates <- ratesOf(subject).orDie
      taxes <- taxesOf(subject).orDie
    } yield row.toTerms(rates, taxes)

  private def todayIn(zone: Zone): UIO[LocalDate] = WalletStateClock.now.map(_.atZone(zone.zoneId).toLocalDate)

  private def scaleOf(asset: AssetId): UIO[Int] =
    assets.assetsInTransaction(List(asset)).map(_.headOption.flatMap(_.scale).fold(DepositSchedule.DefaultScale)(_.value))

  private def recordedOf(terms: DepositTerms): UIO[Map[LocalDate, RecordedAmounts]] =
    for {
      accruals <- accrualsOf(terms.subject).orDie
      written  <- entries.entriesInTransaction(accruals.map(_.entryId))
      byEntry = written.map(e => e.id -> e).toMap
    } yield accruals.flatMap(a => byEntry.get(a.entryId).map(e => a.periodTo -> DepositSchedule.recordedAmounts(terms, e))).toMap

  private def scheduleOf(
      terms: DepositTerms,
      zone: Zone,
      today: LocalDate,
      raw: List[RawPeriod],
      recorded: Map[LocalDate, RecordedAmounts]
  ): UIO[List[SchedulePeriod]] =
    for {
      scale    <- scaleOf(terms.asset)
      balances <- entries.dailyBalancesInTransaction(terms.account, terms.asset, zone)
    } yield DepositSchedule.build(terms, scale, balances, recorded, today, raw)

  private def scheduleOf(terms: DepositTerms, zone: Zone, today: LocalDate, raw: List[RawPeriod]): UIO[List[SchedulePeriod]] =
    recordedOf(terms).flatMap(scheduleOf(terms, zone, today, raw, _))

  // The subject's link must be an active user account of type Asset that no other deposit uses; the account the terms already use may be retired.
  private def depositAccount(subject: Subject, current: Option[AccountId]): IO[DepositAccountInvalid, Account] =
    subject.link match {
      case Some(SubjectLink.AccountLink(id)) =>
        for {
          found <- accounts.accountsInTransaction(List(id)).map(_.headOption).someOrFail(DepositAccountInvalid(subject.id))
          _     <- ZIO
            .fail(DepositAccountInvalid(subject.id))
            .unless((found.isActive || current.contains(id)) && !found.isSystem && found.`type` == AccountType.Asset)
          other <- depositOfAccount(id).orDie
          _     <- ZIO.fail(DepositAccountInvalid(subject.id)).when(other.exists(_ != subject.id))
        } yield found
      case _ => ZIO.fail(DepositAccountInvalid(subject.id))
    }

  private def accepts(account: Account, asset: AssetId): Boolean = account.supportedAssets.isEmpty || account.supportedAssets.contains(asset)

  private def checkReferences(deposit: Account, data: DepositTermsData, kept: Option[AssetId]): IO[DepositReferenceInvalid, Unit] =
    for {
      enabled <- walletAssets.enabledInTransaction(List(data.asset))
      _       <- ZIO
        .fail(DepositReferenceInvalid("asset"))
        .unless((enabled.contains(data.asset) || kept.contains(data.asset)) && accepts(deposit, data.asset))
      referenced <- accounts.accountsInTransaction((data.payoutAccount.toList ++ List(data.incomeAccount) ++ data.taxes.map(_.account)).distinct)
      byId = referenced.map(a => a.id -> a).toMap
      _ <- ZIO.foreachDiscard(data.payoutAccount) { id =>
        ZIO.fail(DepositReferenceInvalid("payoutAccount")).unless(byId.get(id).exists { a =>
          a.isActive && !a.isSystem && a.`type` == AccountType.Asset && a.id != deposit.id && accepts(a, data.asset)
        })
      }
      _ <- ZIO.fail(DepositReferenceInvalid("incomeAccount")).unless(byId.get(data.incomeAccount).exists(a =>
        a.isActive && a.`type` == AccountType.Income
      ))
      _ <- ZIO.foreachDiscard(data.taxes.zipWithIndex) { (tax, i) =>
        ZIO.fail(DepositReferenceInvalid(s"taxes[$i].account")).unless(byId.get(tax.account).exists(a =>
          a.isActive && a.`type` == AccountType.Expense
        ))
      }
    } yield ()

  private def entryOf(
      subject: SubjectId,
      terms: DepositTerms,
      zone: Zone,
      data: AccrualData,
      gross: JBigDecimal,
      taxes: List[JBigDecimal],
      net: JBigDecimal
  ): EntryData = {
    def posting(account: AccountId, amount: JBigDecimal, subject: Option[SubjectId]): Posting =
      Posting(account, terms.asset, Amount.unchecked(BigDecimal(amount)), subject, Tags.empty)

    val taxPostings = terms.taxes.zip(taxes).filter(_._2.signum != 0).map((t, a) => posting(t.account, a, Some(subject)))
    EntryData(
      data.to.atTime(12, 0).atZone(zone.zoneId).toInstant,
      data.description,
      Some(EntryKind.Income),
      Tags.empty,
      List(posting(terms.target, net, None)) ++ taxPostings ++ List(posting(terms.incomeAccount, gross.negate, Some(subject)))
    )
  }
}

object DepositsServiceLive {
  val layer = ZLayer.fromFunction(DepositsServiceLive.apply)
}
