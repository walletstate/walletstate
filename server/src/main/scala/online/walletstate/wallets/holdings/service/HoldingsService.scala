package online.walletstate.wallets.holdings.service

import online.walletstate.wallets.api.SubjectId
import online.walletstate.common.context.{WalletContext, WalletIO}
import online.walletstate.common.db.SqlErrors.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.time.WalletStateClock
import online.walletstate.common.values.{Tags, Zone}
import online.walletstate.wallets.accounts.domain.Account
import online.walletstate.wallets.accounts.service.AccountsService
import online.walletstate.wallets.api.{AccountId, AccountType, AssetId, EntryId, EntryKind}
import online.walletstate.wallets.assets.service.{AssetsService, WalletAssetsService}
import online.walletstate.wallets.entries.domain.*
import online.walletstate.wallets.entries.service.EntriesService
import online.walletstate.wallets.holdings.db.*
import online.walletstate.wallets.holdings.domain.*
import online.walletstate.wallets.instruments.domain.WithheldTax
import online.walletstate.wallets.management.service.WalletZones
import online.walletstate.wallets.subjects.domain.*
import online.walletstate.wallets.subjects.service.SubjectsService
import zio.*

import java.math.BigDecimal as JBigDecimal
import java.time.LocalDate
import org.postgresql.util.PSQLException
import scala.util.Try
type HoldingSetErrors = SubjectNotFound | HoldingSubjectInvalid | HoldingReferenceInvalid

type EntryWriteErrors = EntryAccountRetired | EntryAssetNotEnabled | EntryAssetNotSupported | EntrySubjectRetired

type HoldingOpenErrors = SubjectNotFound | HoldingSettingsNotFound | HoldingPaymentNotFound | HoldingPaymentNotDue | HoldingPartClosed |
  HoldingNotHeld

type HoldingRecordErrors = HoldingOpenErrors | HoldingPayoutMissing | HoldingPaymentAmountsInvalid | HoldingReinvestInvalid | EntryWriteErrors

type HoldingLinkErrors = HoldingOpenErrors | HoldingPayoutMissing | HoldingPaymentAmountsInvalid | EntryNotFound | EntryVersionConflict |
  HoldingEntryLinked | HoldingLinkEntryInvalid | EntryWriteErrors

type HoldingReopenErrors = SubjectNotFound | HoldingSettingsNotFound | HoldingPartNotReopenable | EntryWriteErrors

type HoldingCandidateErrors = SubjectNotFound | HoldingSettingsNotFound | HoldingPaymentNotFound | HoldingPayoutMissing

trait HoldingsService {
  def get(subject: SubjectId): WalletIO[SubjectNotFound | HoldingSettingsNotFound, HoldingSettings]
  def set(subject: SubjectId, data: HoldingSettingsData): WalletIO[HoldingSetErrors, HoldingSettings]
  def remove(subject: SubjectId): WalletIO[SubjectNotFound | HoldingSettingsNotFound, Unit]
  def schedule(subject: SubjectId): WalletIO[SubjectNotFound | HoldingSettingsNotFound, HoldingScheduleView]
  def record(subject: SubjectId, data: PaymentData): WalletIO[HoldingRecordErrors, PaymentPart]
  def link(subject: SubjectId, data: LinkData): WalletIO[HoldingLinkErrors, PaymentPart]
  def skip(subject: SubjectId, key: PartKey): WalletIO[HoldingOpenErrors, PaymentPart]
  def reopen(subject: SubjectId, key: PartKey): WalletIO[HoldingReopenErrors, PaymentPart]
  def candidates(subject: SubjectId, key: PartKey, search: Option[String]): WalletIO[HoldingCandidateErrors, List[LinkCandidate]]
  def overview: WalletIO[Nothing, List[HoldingOverview]]
}

final case class HoldingsServiceLive(
    quill: WalletStateQuill,
    subjects: SubjectsService,
    accounts: AccountsService,
    walletAssets: WalletAssetsService,
    assets: AssetsService,
    entries: EntriesService,
    sources: PaymentSources,
    zones: WalletZones
) extends HoldingsService,
      HoldingsQueries {

  // Everything a close of one part needs, read under the holding's lock.
  private final case class OpenPart(
      settings: HoldingSettings,
      payment: PaymentPerUnit,
      zone: Zone,
      steps: UnitSteps,
      units: JBigDecimal,
      scale: Int,
      payout: Option[AccountId]
  )

  def get(subject: SubjectId): WalletIO[SubjectNotFound | HoldingSettingsNotFound, HoldingSettings] =
    quill.inWallet(subjectOf(subject) *> settingsOf(subject))

  def set(subject: SubjectId, data: HoldingSettingsData): WalletIO[HoldingSetErrors, HoldingSettings] =
    for {
      ctx      <- ZIO.service[WalletContext]
      now      <- WalletStateClock.now
      settings <- quill.inWallet[Any, HoldingSetErrors, HoldingSettings](
        for {
          found    <- subjectOf(subject)
          _        <- lockHolding(subject).orDie
          existing <- settingsRowOf(subject).orDie
          before   <- payoutsOf(subject).orDie
          asset    <- holdingAsset(found, existing.map(_.assetId))
          security <- securityOf(asset)
          _        <- checkReferences(data, security.paymentAsset, before.map(_.accountId).toSet)
          settings = HoldingSettings.make(subject, asset, data, now)
          _ <- deleteSettings(subject).orDie
          _ <- insertSettings(SettingsRows.of(ctx.wallet, settings)).catchAll(e =>
            if (e.isUniqueViolation || e.isForeignKeyViolation) ZIO.fail(HoldingSubjectInvalid(subject)) else ZIO.die(e)
          )
        } yield settings
      )
    } yield settings

  def remove(subject: SubjectId): WalletIO[SubjectNotFound | HoldingSettingsNotFound, Unit] =
    quill.inWallet(
      for {
        _ <- subjectOf(subject)
        _ <- lockHolding(subject).orDie
        _ <- settingsOf(subject)
        _ <- deleteSettings(subject).orDie
      } yield ()
    )

  def schedule(subject: SubjectId): WalletIO[SubjectNotFound | HoldingSettingsNotFound, HoldingScheduleView] =
    quill.inWallet(
      for {
        _        <- subjectOf(subject)
        settings <- settingsOf(subject)
        security <- securityOf(settings.asset)
        zone     <- zones.inTransaction
        steps    <- stepsOf(settings, zone)
        rows     <- partsOf(subject).orDie
        written  <- entries.entriesInTransaction(rows.flatMap(_.entryId))
        system   <- systemAccounts(settings, written)
        known    <- knownAccounts(steps.byAccount.keys ++ settings.payouts.map(_.account) ++ rows.map(_.accountId))
        today    <- todayIn(zone)
        payments = security.payments ++ security.forecast(today)
        scale <- scalesOf(payments.map(_.asset) ++ written.flatMap(_.postings.map(_.asset)))
      } yield HoldingScheduleView(
        HoldingSchedule.unitsTotal(steps.totalAt(today)),
        scheduleOf(settings, security, rows, written.map(e => e.id -> e).toMap, system, steps, known, today, scale)
      )
    )

  def record(subject: SubjectId, data: PaymentData): WalletIO[HoldingRecordErrors, PaymentPart] =
    for {
      ctx  <- ZIO.service[WalletContext]
      part <- quill.inWallet[WalletContext, HoldingRecordErrors, PaymentPart](
        for {
          open   <- openPart(subject, data.key)
          payout <- ZIO.fromOption(open.payout).orElseFail(HoldingPayoutMissing(data.key.account))
          due   = open.payment
          scale = open.scale
          gross <- ZIO.succeed(data.gross.fold(HoldingSchedule.grossOf(open.units, due.perUnit.value.bigDecimal, scale))(_.value.bigDecimal))
          taxes <- taxesFor(due, data, open.settings, gross, scale)
          net = WithheldTax.netOf(gross, taxes)
          _          <- checkAmounts(due, data, open.settings, scale, gross, taxes, net)
          _          <- ZIO.foreachDiscard(data.reinvest)(checkReinvest(_, due, open.settings, scale, net))
          conversion <- accounts.conversionAccountInTransaction
          source     <- sourceOf(open.settings.asset)
          posted     <- ZIO
            .fromOption(entryOf(subject, data, open, payout, source, gross, taxes, net, conversion))
            .orDieWith(_ => new IllegalStateException(s"No entry for ${data.key.`type`} of subject ${subject.toLong}"))
          entry <- written(entries.createInTransaction(posted))
          units = HoldingSchedule.unitsTotal(open.units)
          _ <- closeOwnPart(
            HoldingPaymentRow(
              ctx.wallet,
              subject,
              data.key.date,
              data.key.`type`,
              data.key.account,
              PartStatus.Recorded,
              units,
              Some(payout),
              Some(entry.id),
              None
            )
          )
        } yield PaymentPart(
          data.key.account,
          units,
          total(gross),
          taxes.map(total),
          total(net),
          Some(payout),
          PartStatus.Recorded,
          Some(entry.id),
          data.reinvest.map(re => HoldingSchedule.unitsTotal(re.units.value.bigDecimal))
        )
      )
    } yield part

  def link(subject: SubjectId, data: LinkData): WalletIO[HoldingLinkErrors, PaymentPart] =
    for {
      ctx  <- ZIO.service[WalletContext]
      part <- quill.inWallet[WalletContext, HoldingLinkErrors, PaymentPart](
        for {
          open   <- openPart(subject, data.key)
          payout <- ZIO.fromOption(open.payout).orElseFail(HoldingPayoutMissing(data.key.account))
          entry  <- entries.lockedInTransaction(data.entry, data.version)
          linked <- partOfEntry(entry.id).orDie
          _      <- ZIO.fail(HoldingEntryLinked(entry.id)).when(linked.isDefined)
          known  <- knownAccounts(entry.postings.map(_.account))
          inflow <- ZIO.fromOption(LinkCandidates.inflowOf(entry, payout, open.payment.asset, known)).orElseFail(HoldingLinkEntryInvalid(entry.id))
          _      <- ZIO
            .fail(HoldingLinkEntryInvalid(entry.id))
            .when(data.key.`type` == PaymentType.Redemption && entry.datetime.atZone(open.zone.zoneId).toLocalDate.isBefore(data.key.date))
          received = inflow.amount.value.bigDecimal
          amounts <- ZIO.fromEither(
            HoldingSchedule.linkedAmounts(
              open.payment,
              open.settings,
              open.scale,
              open.units,
              received,
              data.gross.map(_.value.bigDecimal),
              data.taxes.map(_.map(_.value.bigDecimal))
            )
          )
          conversion <- accounts.conversionAccountInTransaction
          source     <- sourceOf(open.settings.asset)
          linkedAs   <- ZIO
            .fromOption(linkedEntry(subject, data, open, payout, source, inflow, amounts, conversion))
            .orDieWith(_ => new IllegalStateException(s"No entry for ${data.key.`type`} of subject ${subject.toLong}"))
          (kind, postings) = linkedAs
          _ <- written(
            entries.updateInTransaction(
              entry.id,
              entry.version,
              EntryData(entry.datetime, data.description.orElse(entry.description), Some(kind), entry.tags, postings)
            )
          )
          units = HoldingSchedule.unitsTotal(open.units)
          _ <- closePart(
            HoldingPaymentRow(
              ctx.wallet,
              subject,
              data.key.date,
              data.key.`type`,
              data.key.account,
              PartStatus.Linked,
              units,
              Some(payout),
              Some(entry.id),
              Some(entry.version)
            )
          )
        } yield PaymentPart(
          data.key.account,
          units,
          total(amounts.gross),
          amounts.taxes.map(total),
          total(received),
          Some(payout),
          PartStatus.Linked,
          Some(entry.id),
          None
        )
      )
    } yield part

  def skip(subject: SubjectId, key: PartKey): WalletIO[HoldingOpenErrors, PaymentPart] =
    for {
      ctx  <- ZIO.service[WalletContext]
      part <- quill.inWallet[WalletContext, HoldingOpenErrors, PaymentPart](
        for {
          open <- openPart(subject, key)
          units = HoldingSchedule.unitsTotal(open.units)
          _ <- closeOwnPart(
            HoldingPaymentRow(ctx.wallet, subject, key.date, key.`type`, key.account, PartStatus.Skipped, units, None, None, None)
          )
        } yield HoldingSchedule.computedPart(key.account, open.units, Some(open.payment), open.settings, open.scale, None, PartStatus.Skipped)
      )
    } yield part

  def reopen(subject: SubjectId, key: PartKey): WalletIO[HoldingReopenErrors, PaymentPart] =
    quill.inWallet(
      for {
        _        <- subjectOf(subject)
        _        <- lockHolding(subject).orDie
        locked   <- lockSettingsRow(subject).orDie
        _        <- ZIO.fail(HoldingSettingsNotFound(subject)).unless(locked)
        settings <- settingsOf(subject)
        rows     <- partsOf(subject).orDie
        row      <- ZIO.fromOption(rows.find(sameKey(_, key))).orElseFail(HoldingPartNotReopenable(PartStatus.Due))
        _        <- row.status match {
          case PartStatus.Skipped => ZIO.unit
          case PartStatus.Linked  => restore(row)
          case other              => ZIO.fail(HoldingPartNotReopenable(other))
        }
        _        <- deletePart(subject, key.date, key.`type`, key.account).orDie
        security <- securityOf(settings.asset)
        known    <- knownAccounts(List(key.account))
        payment = security.payments.find(p => p.date == key.date && p.`type` == key.`type`)
        scale <- scalesOf(payment.map(_.asset).toList)
      } yield HoldingSchedule.computedPart(
        key.account,
        row.units.value.bigDecimal,
        payment,
        settings,
        scale(payment.fold(settings.asset)(_.asset)),
        settings.payoutOf(key.account, known, payment.map(_.asset)),
        PartStatus.Due
      )
    )

  def candidates(subject: SubjectId, key: PartKey, search: Option[String]): WalletIO[HoldingCandidateErrors, List[LinkCandidate]] =
    quill.inWallet(
      for {
        _        <- subjectOf(subject)
        settings <- settingsOf(subject)
        security <- securityOf(settings.asset)
        due      <- ZIO.fromOption(security.payments.find(p => p.date == key.date && p.`type` == key.`type`)).orElseFail(
          HoldingPaymentNotFound(subject, key.date, key.`type`)
        )
        known  <- knownAccounts(List(key.account))
        payout <- ZIO.fromOption(settings.payoutOf(key.account, known, Some(due.asset))).orElseFail(HoldingPayoutMissing(key.account))
        zone   <- zones.inTransaction
        today  <- todayIn(zone)
        steps  <- stepsOf(settings, zone)
        scale  <- scalesOf(List(due.asset)).map(_(due.asset))
        units = HoldingSchedule.heldOn(steps, key.date, today, due.recordDate).toMap.getOrElse(key.account, JBigDecimal.ZERO)
        net   = HoldingSchedule.computedPart(key.account, units, Some(due), settings, scale, Some(payout), PartStatus.Due).net.value.bigDecimal
        scope = search.map(_.trim).filter(_.nonEmpty) match {
          case Some(text) => InflowScope.Matching(text, amountOf(text))
          case None       =>
            InflowScope.Between(
              key.date.minusDays(
                if (key.`type` == PaymentType.Redemption) 0L else LinkCandidates.DaysBefore.toLong
              ).atStartOfDay(zone.zoneId).toInstant,
              key.date.plusDays(LinkCandidates.DaysAfter + 1L).atStartOfDay(zone.zoneId).toInstant
            )
        }
        found  <- entries.inflowsInTransaction(payout, due.asset, scope)
        closed <- allParts.orDie
        others <- knownAccounts(found.flatMap(_.postings.map(_.account)))
        ordered = scope match {
          case _: InflowScope.Between => Some(Closeness(net, key.date, zone.zoneId))
          case _                      => None
        }
      } yield LinkCandidates.of(found, payout, due.asset, others, closed.flatMap(_.entryId).toSet, ordered)
    )

  def overview: WalletIO[Nothing, List[HoldingOverview]] =
    quill.inWallet(
      for {
        zone       <- zones.inTransaction
        rows       <- allSettingsRows.orDie
        taxes      <- allTaxes.orDie
        payouts    <- allPayouts.orDie
        parts      <- allParts.orDie
        found      <- subjects.subjectsInTransaction(rows.map(_.subjectId))
        written    <- entries.entriesInTransaction(parts.flatMap(_.entryId))
        held       <- assets.assetsInTransaction(rows.map(_.assetId).distinct)
        securities <- ZIO.foreach(held.groupBy(_.`type`).toList)((tpe, group) =>
          ZIO.foreach(sources.of(tpe).toList)(_.paymentsInTransaction(group.map(_.id))).map(_.flatten.toMap.toList)
        )
        bySecurity = securities.flatten.toMap
        bySubject  = found.map(s => s.id -> s).toMap
        byEntry    = written.map(e => e.id -> e).toMap
        scale <- scalesOf(bySecurity.values.flatMap(_.payments.map(_.asset)).toList ++ written.flatMap(_.postings.map(_.asset)))
        today <- todayIn(zone)
        shown = rows.filter(r => bySubject.contains(r.subjectId)).map { row =>
          row.toSettings(taxes.filter(_.subjectId == row.subjectId), payouts.filter(_.subjectId == row.subjectId))
        }
        withSteps <- ZIO.foreach(shown)(settings => stepsOf(settings, zone).map(settings -> _))
        known     <- knownAccounts(withSteps.flatMap(_._2.byAccount.keys) ++ payouts.map(_.accountId) ++ parts.map(_.accountId))
        items     <- ZIO.foreach(withSteps) { (settings, steps) =>
          val security = bySecurity.getOrElse(settings.asset, SecurityPayments(None, Nil))
          val subject  = bySubject(settings.subject)
          val closed   = parts.filter(_.subjectId == settings.subject)
          for {
            system <- systemAccounts(settings, closed.flatMap(p => p.entryId.flatMap(byEntry.get)))
            schedule = scheduleOf(settings, security, closed, byEntry, system, steps, known, today, scale)
          } yield HoldingOverview(
            SubjectView.of(subject),
            subject.kind,
            settings,
            HoldingSchedule.unitsTotal(steps.totalAt(today)),
            security.bond,
            security.distributions,
            schedule.find(_.status == PaymentStatus.Upcoming).map(p => NextPayment(p.date, p.`type`, p.net, p.forecast)),
            schedule.filter(_.status == PaymentStatus.Due)
          )
        }
      } yield items.sortBy(i => (i.subject.name.value.toLowerCase, i.subject.id.toLong))
    )

  // Reads everything the close of the part needs, under the lock of the holding, and checks that the part is open, due and held.
  private def openPart(subject: SubjectId, key: PartKey): ZIO[WalletContext, HoldingOpenErrors, OpenPart] =
    for {
      _        <- subjectOf(subject)
      _        <- lockHolding(subject).orDie
      locked   <- lockSettingsRow(subject).orDie
      _        <- ZIO.fail(HoldingSettingsNotFound(subject)).unless(locked)
      settings <- settingsOf(subject)
      rows     <- partsOf(subject).orDie
      _        <- ZIO.foreachDiscard(rows.find(sameKey(_, key)))(r => ZIO.fail(HoldingPartClosed(key.date, key.`type`, key.account, r.status)))
      security <- securityOf(settings.asset)
      due      <- ZIO.fromOption(security.payments.find(p => p.date == key.date && p.`type` == key.`type`)).orElseFail(
        HoldingPaymentNotFound(subject, key.date, key.`type`)
      )
      zone  <- zones.inTransaction
      today <- todayIn(zone)
      _     <- ZIO.fail(HoldingPaymentNotDue(key.date)).when(key.date.isAfter(today))
      steps <- stepsOf(settings, zone)
      units <- ZIO.fromOption(HoldingSchedule.heldOn(steps, key.date, today, due.recordDate).toMap.get(key.account)).orElseFail(
        HoldingNotHeld(key.date, key.account)
      )
      scale <- scalesOf(List(due.asset)).map(_(due.asset))
      known <- knownAccounts(List(key.account))
    } yield OpenPart(settings, due, zone, steps, units, scale, settings.payoutOf(key.account, known, Some(due.asset)))

  private def amountOf(text: String): Option[BigDecimal] =
    Try(BigDecimal(text.filterNot(c => c.isWhitespace || c == '\u00A0' || c == '\u202F').replace(',', '.'))).toOption

  private def sameKey(row: HoldingPaymentRow, key: PartKey): Boolean =
    row.payDate == key.date && row.`type` == key.`type` && row.accountId == key.account

  private def closePart(row: HoldingPaymentRow): IO[HoldingPartClosed | HoldingEntryLinked, Unit] =
    for {
      stored <- partsOf(row.subjectId).orDie.map(_.find(sameRow(_, row)))
      _      <- ZIO.fail(HoldingPartClosed(row.payDate, row.`type`, row.accountId, stored.fold(row.status)(_.status))).when(stored.isDefined)
      _      <- ZIO.foreachDiscard(row.entryId)(id => partOfEntry(id).orDie.flatMap(p => ZIO.fail(HoldingEntryLinked(id)).when(p.isDefined)))
      _      <- insertPart(row).catchAll[Any, HoldingPartClosed | HoldingEntryLinked, Unit] {
        case e: PSQLException if e.isUniqueViolation =>
          val byEntry = Option(e.getServerErrorMessage).flatMap(m => Option(m.getConstraint)).exists(_ != "holding_payments_pkey")
          row.entryId match {
            case Some(id) if byEntry => ZIO.fail(HoldingEntryLinked(id): HoldingPartClosed | HoldingEntryLinked)
            case _                   => ZIO.fail(HoldingPartClosed(row.payDate, row.`type`, row.accountId, row.status))
          }
        case e => ZIO.die(e)
      }
    } yield ()

  private def closeOwnPart(row: HoldingPaymentRow): IO[HoldingPartClosed, Unit] =
    closePart(row).catchAll {
      case e: HoldingPartClosed  => ZIO.fail(e)
      case e: HoldingEntryLinked => ZIO.die(new IllegalStateException(e.message))
    }

  private def sameRow(a: HoldingPaymentRow, b: HoldingPaymentRow): Boolean =
    a.payDate == b.payDate && a.`type` == b.`type` && a.accountId == b.accountId

  // Writes the version the entry had before it was linked as a new version; an entry that is gone or no longer linked leaves nothing to restore.
  private def restore(row: HoldingPaymentRow): ZIO[WalletContext, EntryWriteErrors, Unit] =
    for {
      id      <- ZIO.fromOption(row.entryId).orDieWith(_ => new IllegalStateException("A linked part has no entry"))
      current <- entries.entriesInTransaction(List(id)).map(_.headOption)
      _       <- current match {
        case None          => ZIO.unit
        case Some(current) =>
          entries.lockedInTransaction(id, current.version).foldZIO(
            {
              case _: EntryNotFound        => ZIO.unit
              case _: EntryVersionConflict => restore(row)
            },
            locked =>
              partOfEntry(id).orDie.flatMap {
                case None    => ZIO.unit
                case Some(_) =>
                  for {
                    before <- entries.versionInTransaction(id, row.linkedVersion.getOrElse(0)).someOrFail(()).orDieWith(_ =>
                      new IllegalStateException(s"Entry ${id.toLong} has no version ${row.linkedVersion}")
                    )
                    _ <- written(
                      entries.updateInTransaction(
                        id,
                        locked.version,
                        EntryData(before.datetime, before.description, before.kind, before.tags, before.postings)
                      )
                    )
                  } yield ()
              }
          )
      }
    } yield ()

  // The write errors of entries that the member can act on; the others cannot happen for postings built from a valid part.
  private def written[A](io: ZIO[WalletContext, EntryError, A]): ZIO[WalletContext, EntryWriteErrors, A] =
    io.catchAll {
      case e: EntryAccountRetired    => ZIO.fail(e)
      case e: EntryAssetNotEnabled   => ZIO.fail(e)
      case e: EntryAssetNotSupported => ZIO.fail(e)
      case e: EntrySubjectRetired    => ZIO.fail(e)
      case other                     => ZIO.die(new IllegalStateException(other.message))
    }

  // A taxable payment takes the given taxes or computes them from the gross; an untaxed one has none.
  private def taxesFor(
      payment: PaymentPerUnit,
      data: PaymentData,
      settings: HoldingSettings,
      gross: JBigDecimal,
      scale: Int
  ): UIO[List[JBigDecimal]] =
    ZIO.succeed(
      if (!payment.taxable) data.taxes.getOrElse(Nil).map(_.value.bigDecimal)
      else data.taxes.map(_.map(_.value.bigDecimal)).getOrElse(WithheldTax.of(settings.taxes, gross, scale))
    )

  private def checkAmounts(
      payment: PaymentPerUnit,
      data: PaymentData,
      settings: HoldingSettings,
      scale: Int,
      gross: JBigDecimal,
      taxes: List[JBigDecimal],
      net: JBigDecimal
  ): IO[HoldingPaymentAmountsInvalid, Unit] = {
    def fine(value: JBigDecimal): Boolean = value.stripTrailingZeros.scale <= scale
    val invalid: Option[String]           =
      if (payment.taxable && taxes.size != settings.taxes.size) Some("taxes")
      else if (!payment.taxable && data.taxes.exists(_.nonEmpty)) Some("taxes")
      else if (!fine(gross)) Some("gross")
      else taxes.indexWhere(!fine(_)) match {
        case -1 => Option.when(net.signum <= 0)("gross")
        case i  => Some(s"taxes[$i]")
      }
    ZIO.foreachDiscard(invalid)(f => ZIO.fail(HoldingPaymentAmountsInvalid(f)))
  }

  private def checkReinvest(
      reinvest: ReinvestData,
      payment: PaymentPerUnit,
      settings: HoldingSettings,
      scale: Int,
      net: JBigDecimal
  ): IO[HoldingReinvestInvalid, Unit] = {
    def fine(value: JBigDecimal, to: Int): Boolean = value.stripTrailingZeros.scale <= to
    val cost                                       = reinvest.cost.fold(net)(_.value.bigDecimal)
    for {
      _ <- ZIO.fail(HoldingReinvestInvalid("reinvest")).unless(payment.`type` == PaymentType.Distribution || payment.`type` == PaymentType.Dividend)
      held    <- scalesOf(List(settings.asset)).map(_(settings.asset))
      _       <- ZIO.fail(HoldingReinvestInvalid("reinvest.units")).unless(fine(reinvest.units.value.bigDecimal, held))
      _       <- ZIO.fail(HoldingReinvestInvalid("reinvest.cost")).unless(cost.compareTo(net) <= 0 && fine(cost, scale))
      account <- accounts.accountsInTransaction(List(reinvest.account)).map(_.headOption)
      _       <- ZIO.fail(HoldingReinvestInvalid("reinvest.account")).unless(account.exists { a =>
        a.isActive && !a.isSystem && a.`type` == AccountType.Asset && HoldingSettings.accepts(a, Some(settings.asset))
      })
    } yield ()
  }

  private def entryOf(
      subject: SubjectId,
      data: PaymentData,
      open: OpenPart,
      payout: AccountId,
      source: Option[PaymentSource],
      gross: JBigDecimal,
      taxes: List[JBigDecimal],
      net: JBigDecimal,
      conversion: AccountId
  ): Option[EntryData] = {
    val settings                                   = open.settings
    val payment                                    = open.payment
    val posted: Option[(EntryKind, List[Posting])] =
      if (payment.taxable) {
        val income     = HoldingSchedule.incomePostings(settings, subject, payment.asset, payout, gross, taxes, net)
        val reinvested = data.reinvest.toList.flatMap(re =>
          HoldingSchedule.reinvestPostings(
            settings.asset,
            subject,
            payout,
            payment.asset,
            re.cost.fold(net)(_.value.bigDecimal),
            re.units.value.bigDecimal,
            re.account,
            conversion
          )
        )
        Some((EntryKind.Income, income ++ reinvested))
      } else
        source
          .flatMap(
            _.untaxed(
              UntaxedPayment(
                subject,
                data.key.`type`,
                settings.asset,
                payment.asset,
                gross,
                payout,
                conversion,
                List(data.key.account -> open.units)
              )
            )
          )
          .map(e => (e.kind, e.postings))
    posted.map((kind, postings) =>
      EntryData(data.key.date.atTime(12, 0).atZone(open.zone.zoneId).toInstant, data.description, Some(kind), Tags.empty, postings)
    )
  }

  // The kind and postings a linked entry gets: the inflow as it was, against the payment's own side.
  private def linkedEntry(
      subject: SubjectId,
      data: LinkData,
      open: OpenPart,
      payout: AccountId,
      source: Option[PaymentSource],
      inflow: Posting,
      amounts: LinkedAmounts,
      conversion: AccountId
  ): Option[(EntryKind, List[Posting])] =
    if (open.payment.taxable)
      Some(
        (
          EntryKind.Income,
          HoldingSchedule.linkedIncomePostings(open.settings, subject, open.payment.asset, inflow, amounts.gross, amounts.taxes)
        )
      )
    else
      source
        .flatMap(
          _.untaxed(
            UntaxedPayment(
              subject,
              data.key.`type`,
              open.settings.asset,
              open.payment.asset,
              amounts.gross,
              payout,
              conversion,
              List(data.key.account -> open.units)
            )
          )
        )
        .map(HoldingSchedule.linkedUntaxed(_, payout, open.payment.asset, inflow))
        .map(e => (e.kind, e.postings))

  private def total(value: JBigDecimal): Total = Total.unchecked(BigDecimal(value))

  private def subjectOf(id: SubjectId): IO[SubjectNotFound, Subject] =
    subjects.subjectsInTransaction(List(id)).map(_.headOption).someOrFail(SubjectNotFound(id))

  private def settingsOf(subject: SubjectId): IO[HoldingSettingsNotFound, HoldingSettings] =
    for {
      row     <- settingsRowOf(subject).orDie.someOrFail(HoldingSettingsNotFound(subject))
      taxes   <- taxesOf(subject).orDie
      payouts <- payoutsOf(subject).orDie
    } yield row.toSettings(taxes, payouts)

  private def todayIn(zone: Zone): UIO[LocalDate] =
    WalletStateClock.now.map(_.atZone(zone.zoneId).toLocalDate)

  private def stepsOf(settings: HoldingSettings, zone: Zone): UIO[UnitSteps] =
    entries.assetAccountsDailyBalancesInTransaction(settings.asset, zone).map(UnitSteps.of)

  private def knownAccounts(ids: Iterable[AccountId]): UIO[Map[AccountId, Account]] =
    accounts.accountsInTransaction(ids.toList.distinct).map(_.map(a => a.id -> a).toMap)

  private def scalesOf(ids: List[AssetId]): UIO[AssetId => Int] =
    assets.assetsInTransaction(ids.distinct).map { found =>
      val byId = found.map(a => a.id -> a.scale.fold(HoldingSchedule.DefaultScale)(_.value)).toMap
      id => byId.getOrElse(id, HoldingSchedule.DefaultScale)
    }

  // The payments of the asset's type, empty while its terms are not known or its type has no source.
  private def securityOf(asset: AssetId): UIO[SecurityPayments] =
    for {
      source <- sourceOf(asset)
      known  <- ZIO.foreach(source)(_.paymentsInTransaction(List(asset)))
    } yield known.flatMap(_.get(asset)).getOrElse(SecurityPayments(None, Nil))

  private def sourceOf(asset: AssetId): UIO[Option[PaymentSource]] =
    assets.assetsInTransaction(List(asset)).map(_.headOption.flatMap(a => sources.of(a.`type`)))

  private def scheduleOf(
      settings: HoldingSettings,
      security: SecurityPayments,
      rows: List[HoldingPaymentRow],
      byEntry: Map[EntryId, Entry],
      system: Set[AccountId],
      steps: UnitSteps,
      known: Map[AccountId, Account],
      today: LocalDate,
      scale: AssetId => Int
  ): List[HoldingPayment] =
    HoldingSchedule.build(
      security.payments ++ security.forecast(today),
      settings,
      scale,
      today,
      steps,
      closedOf(settings, rows, byEntry, system),
      (account, asset) => settings.payoutOf(account, known, Some(asset))
    )

  // A part whose entry is gone cannot be shown; deleting an entry removes its row, so this only skips what is not in `byEntry`.
  private def closedOf(
      settings: HoldingSettings,
      rows: List[HoldingPaymentRow],
      byEntry: Map[EntryId, Entry],
      system: Set[AccountId]
  ): Map[(LocalDate, PaymentType), Map[AccountId, ClosedPart]] =
    rows
      .flatMap { r =>
        val units = r.units.value.bigDecimal
        val part  = r.entryId match {
          case None     => Some(ClosedPart(r.status, units, None, None))
          case Some(id) =>
            for {
              entry  <- byEntry.get(id)
              payout <- r.payoutAccountId
            } yield ClosedPart(r.status, units, Some(payout), Some(HoldingSchedule.recordedAmounts(settings, entry, payout, system)))
        }
        part.map(c => (r.payDate, r.`type`, r.accountId, c))
      }
      .groupBy((date, tpe, _, _) => (date, tpe))
      .view
      .mapValues(_.map((_, _, account, c) => account -> c).toMap)
      .toMap

  // The system accounts among those that received the held asset in the closing entries.
  private def systemAccounts(settings: HoldingSettings, written: List[Entry]): UIO[Set[AccountId]] = {
    val receivers = written.flatMap(_.postings.filter(p => p.asset == settings.asset && p.amount.value.signum > 0).map(_.account)).distinct
    if (receivers.isEmpty) ZIO.succeed(Set.empty) else accounts.accountsInTransaction(receivers).map(_.filter(_.isSystem).map(_.id).toSet)
  }

  // The subject's link must be an active wallet asset of a type with payments that no other holding uses; the one the settings already use may be disabled.
  private def holdingAsset(subject: Subject, current: Option[AssetId]): IO[HoldingSubjectInvalid, AssetId] =
    subject.link match {
      case Some(SubjectLink.AssetLink(id)) =>
        for {
          found   <- assets.assetsInTransaction(List(id)).map(_.headOption)
          _       <- ZIO.fail(HoldingSubjectInvalid(subject.id)).unless(found.exists(a => sources.of(a.`type`).isDefined))
          enabled <- walletAssets.enabledInTransaction(List(id))
          _       <- ZIO.fail(HoldingSubjectInvalid(subject.id)).unless(enabled.contains(id) || current.contains(id))
          other   <- holdingOfAsset(id).orDie
          _       <- ZIO.fail(HoldingSubjectInvalid(subject.id)).when(other.exists(_ != subject.id))
        } yield id
      case _ => ZIO.fail(HoldingSubjectInvalid(subject.id))
    }

  // A rule's account may have been retired since the rule was set; it stays valid while it is kept as it was.
  private def checkReferences(
      data: HoldingSettingsData,
      paymentAsset: Option[AssetId],
      ruled: Set[AccountId]
  ): IO[HoldingReferenceInvalid, Unit] =
    for {
      referenced <- accounts.accountsInTransaction(
        (data.payouts.flatMap(r => List(r.account, r.payoutAccount)) ++ List(data.incomeAccount) ++ data.taxes.map(_.account)).distinct
      )
      byId = referenced.map(a => a.id -> a).toMap
      _ <- ZIO.foreachDiscard(data.payouts.zipWithIndex) { (rule, i) =>
        ZIO.fail(HoldingReferenceInvalid(s"payouts[$i].account")).unless(byId.get(rule.account).exists { a =>
          (a.isActive || ruled.contains(a.id)) && !a.isSystem && a.`type` == AccountType.Asset
        }) *>
          ZIO.fail(HoldingReferenceInvalid(s"payouts[$i].payoutAccount")).unless(byId.get(rule.payoutAccount).exists { a =>
            a.isActive && !a.isSystem && a.`type` == AccountType.Asset && paymentAsset.forall(asset => HoldingSettings.accepts(a, Some(asset)))
          })
      }
      _ <- ZIO.fail(HoldingReferenceInvalid("incomeAccount")).unless(byId.get(data.incomeAccount).exists(a =>
        a.isActive && a.`type` == AccountType.Income
      ))
      _ <- ZIO.foreachDiscard(data.taxes.zipWithIndex) { (tax, i) =>
        ZIO.fail(HoldingReferenceInvalid(s"taxes[$i].account")).unless(byId.get(tax.account).exists(a =>
          a.isActive && a.`type` == AccountType.Expense
        ))
      }
    } yield ()
}

object HoldingsServiceLive {
  val layer = ZLayer.fromFunction(HoldingsServiceLive.apply)
}
