package online.walletstate.imports.domain

import online.walletstate.common.validation.Rule
import online.walletstate.common.values.{Tag, TagValue, Tags}
import online.walletstate.wallets.api.*
import zio.schema.annotation.discriminatorName
import zio.schema.{DeriveSchema, Schema}

/** Why a row yields no draft. */
@discriminatorName("kind")
enum SkipReason {

  /** A bound field of the row could not be read; the row's problems say why. */
  case FieldProblem(field: FieldName)

  /** `binding` is `account`, `amount` or `datetime`; an item without a dedup key is skipped with `dedup`. */
  case MissingValue(binding: String)
  case AccountUnresolved(value: Option[String])
  case ZeroAmount
  case AssetUnresolved
}

object SkipReason {
  given Schema[SkipReason] = DeriveSchema.gen[SkipReason]
}

enum RowOutcome {
  case Drafted(draft: EntryDraft)
  case Skipped(reason: SkipReason)
}

/** Maps one extracted row into an entry draft, purely from the row, the bindings, the lookups and the wallet's accounts. */
object Mapping {

  private def maxLength(rules: List[Rule]): Int = rules.collectFirst { case Rule.MaxLength(n) => n }.getOrElse(Int.MaxValue)

  private val MaxDescription: Int = maxLength(EntryDescription.constraint.rules)
  private val MaxTagValue: Int    = maxLength(TagValue.constraint.rules)

  private val OwnTypes = Set(AccountType.Asset, AccountType.Liability)
  private val Transfer = Set(AccountType.Asset, AccountType.Liability, AccountType.Equity)

  def map(
      row: Row,
      bindings: Bindings,
      lookups: Map[LookupId, Lookup],
      accounts: Map[AccountId, AccountRef],
      unsorted: AccountId
  ): RowOutcome = {
    def value(name: FieldName): Option[FieldValue]                           = row.values.get(name)
    def text(name: FieldName): Option[String]                                = value(name).map(_.show)
    def resolve(lookup: LookupId, fields: List[FieldName]): Option[TargetId] =
      lookups.get(lookup).flatMap(_.resolve(fields.map(text)))

    val bound: List[FieldName] =
      bindings.account.field.toList ++ List(bindings.amount) ++ bindings.asset.flatMap(_.field).toList ++
        List(bindings.datetime) ++ bindings.description.toList ++ bindings.counterpart.toList.flatMap(_.fields) ++
        bindings.fees.map(_.field) ++ bindings.tags.map(_.field)

    val accountText = bindings.account.field.flatMap(text)

    val problem = bound.find(name => row.problems.exists(_.field == name))

    val accountId: Option[AccountId] = bindings.account.fixed.orElse(
      bindings.account.lookup.zip(bindings.account.field).flatMap((l, f) => resolve(l, List(f))).map(t => AccountId.fromLong(t.toLong))
    )
    val account: Option[AccountRef] =
      accountId.flatMap(accounts.get).filter(a => a.isActive && !a.isSystem && OwnTypes.contains(a.`type`))

    def assetOf(account: AccountRef): Option[AssetId] =
      bindings.asset
        .flatMap(a => a.fixed.orElse(a.lookup.zip(a.field).flatMap((l, f) => resolve(l, List(f))).map(t => AssetId.fromLong(t.toLong))))
        .orElse(account.supportedAssets.headOption)

    val drafted: Either[SkipReason, RowOutcome] = for {
      _      <- problem.fold[Either[SkipReason, Unit]](Right(()))(n => Left(SkipReason.FieldProblem(n)))
      _      <- Either.cond(bindings.account.fixed.nonEmpty || accountText.nonEmpty, (), SkipReason.MissingValue("account"))
      amount <- value(bindings.amount).collect { case FieldValue.Number(v) => v }.toRight(SkipReason.MissingValue("amount"))
      moment <- value(bindings.datetime).collect { case FieldValue.Moment(v) => v }.toRight(SkipReason.MissingValue("datetime"))
      owner  <- account.toRight(SkipReason.AccountUnresolved(accountText))
      _      <- Either.cond(amount.signum != 0, (), SkipReason.ZeroAmount)
      asset  <- assetOf(owner).toRight(SkipReason.AssetUnresolved)
    } yield {
      val counterpart: AccountId = bindings.counterpart
        .flatMap(c => resolve(c.lookup, c.fields))
        .map(t => AccountId.fromLong(t.toLong))
        .filter(_ != owner.id)
        .getOrElse(unsorted)
      val fees = bindings.fees.flatMap { f =>
        value(f.field).collect { case FieldValue.Number(v) if v.signum != 0 => (f.category, BigDecimal(v.bigDecimal.abs)) }
      }
      val postings =
        List(posting(owner.id, asset, amount), posting(counterpart, asset, negate(amount))) ++
          fees.flatMap((category, fee) => List(posting(owner.id, asset, negate(fee)), posting(category, asset, fee)))
      val kind =
        if (counterpart != unsorted && accounts.get(counterpart).exists(a => Transfer.contains(a.`type`))) EntryKind.Transfer
        else if (amount.signum < 0) EntryKind.Spending
        else EntryKind.Income
      val description = bindings.description.flatMap(text).flatMap(t => EntryDescription.from(t.take(MaxDescription)))
      val tags        = Tags.of(bindings.tags.flatMap(t => text(t.field).flatMap(v => TagValue.from(v.take(MaxTagValue))).map(Tag(t.key, _))))
      RowOutcome.Drafted(EntryDraft(moment, description, kind, tags, postings))
    }

    drafted.fold(RowOutcome.Skipped(_), identity)
  }

  // Exact: Scala's unary minus rounds to 34 digits, amounts may have 38.
  private def negate(v: BigDecimal): BigDecimal = BigDecimal(v.bigDecimal.negate())

  private def posting(account: AccountId, asset: AssetId, amount: BigDecimal): PostingDraft = PostingDraft(account, asset, Amount.unchecked(amount))
}
