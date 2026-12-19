package online.walletstate.wallets.entries.http

import online.walletstate.wallets.api.LedgerFilterValidation
import online.walletstate.common.ids.IdCompanion
import online.walletstate.common.paging.{Cursor, PageRequest}
import online.walletstate.common.validation.{Constraint, FieldViolation, Rule, Validator}
import online.walletstate.common.values.Tags

import online.walletstate.wallets.api.{AccountId, Amount, AssetId, EntryDescription, EntryKind}
import online.walletstate.wallets.entries.domain.*
import online.walletstate.wallets.entries.http.SimpleFormBody.*
import online.walletstate.wallets.api.SubjectId
import zio.prelude.Validation

import java.time.Instant
import scala.util.Try
object EntriesValidation {

  val DefaultLimit: Int = 50
  val MaxLimit: Int     = 100

  private def pass[In, A](get: In => A): Validator[In, A] = Validator[In, A](Nil, in => Validation.succeed(get(in)))

  private def idOf[T](companion: IdCompanion[T]): Constraint[String, T] = LedgerFilterValidation.idOf(companion)

  private val instant: Constraint[String, Instant] = new Constraint[String, Instant] {
    val rules: List[Rule] = List(Rule.Pattern("instant"))

    def validate(raw: String): Validation[Rule, Instant] =
      Try(Instant.parse(raw.trim)).fold(_ => Validation.fail(Rule.Pattern("instant")), Validation.succeed(_))
  }

  // A blank description is no description.
  private def description[In](get: In => Option[String]): Validator[In, Option[EntryDescription]] =
    Validator.field("description", in => get(in).map(_.trim).filter(_.nonEmpty), Constraint.optional(EntryDescription.constraint))

  private val posting: Validator[PostingBody, Posting] =
    Validator(
      Validator(pass[PostingBody, AccountId](_.account), pass[PostingBody, AssetId](_.asset))((_, _)),
      Validator.field("amount", (p: PostingBody) => p.amount, Amount.constraint),
      pass[PostingBody, Option[SubjectId]](_.subject),
      Tags.validator((p: PostingBody) => p.tags)
    ) { case ((account, asset), amount, subject, tags) => Posting(account, asset, amount, subject, tags) }

  private final case class Header(datetime: Instant, description: Option[EntryDescription], tags: Tags)

  private def header[In](
      datetime: In => Instant,
      desc: In => Option[String],
      tags: In => List[online.walletstate.common.values.TagInput]
  ): Validator[In, Header] =
    Validator(
      pass[In, Instant](datetime),
      description(desc),
      Tags.validator(tags)
    )(Header.apply)

  private def entry[In](
      datetime: In => Instant,
      desc: In => Option[String],
      kind: In => Option[String],
      tags: In => List[online.walletstate.common.values.TagInput],
      postings: In => List[PostingBody]
  ): Validator[In, EntryData] =
    Validator(
      header(datetime, desc, tags),
      Validator.field("kind", kind, Constraint.optional(EntryKind.constraint)),
      Validator(
        Validator.field("postings", postings, Constraint.size[PostingBody](Ledger.MinPostings, Ledger.MaxPostings)),
        Validator.each("postings", postings, posting)
      )((_, ps) => ps)
    )((h, k, ps) => EntryData(h.datetime, h.description, k, h.tags, ps))

  private val version = Constraint.range(1, Int.MaxValue)

  val create: Validator[EntryBody, EntryData] =
    entry[EntryBody](_.datetime, _.description, _.kind, _.tags, _.postings)

  val update: Validator[UpdateEntryBody, (Int, EntryData)] =
    Validator(
      Validator.field("version", (b: UpdateEntryBody) => b.version, version),
      entry[UpdateEntryBody](_.datetime, _.description, _.kind, _.tags, _.postings)
    )((v, data) => (v, data))

  private def prefixed(name: String)(v: FieldViolation): FieldViolation = v.copy(field = s"$name.${v.field}")

  private def fee: Validator[FeeBody, Fee] =
    Validator(
      pass[FeeBody, AccountId](_.category),
      Validator.field("amount", (f: FeeBody) => f.amount, PositiveAmount.constraint)
    )(Fee.apply)

  private def leg: Validator[LegBody, Leg] =
    Validator(
      pass[LegBody, AccountId](_.account),
      pass[LegBody, AssetId](_.asset),
      Validator.field("amount", (l: LegBody) => l.amount, PositiveAmount.constraint)
    )(Leg.apply)

  private def optionalFee[In](get: In => Option[FeeBody]): Validator[In, Option[Fee]] =
    Validator(
      fee.fields.map(prefixed("fee")),
      in => get(in).fold[Validation[FieldViolation, Option[Fee]]](Validation.succeed(None))(f => fee.run(f).map(Some(_)).mapError(prefixed("fee")))
    )

  private val spending: Validator[SpendingForm, SimpleForm] =
    Validator(
      Validator(pass[SpendingForm, AccountId](_.account), pass[SpendingForm, AccountId](_.category))((_, _)),
      Validator(
        pass[SpendingForm, AssetId](_.asset),
        Validator.field("amount", (f: SpendingForm) => f.amount, PositiveAmount.constraint)
      )((_, _)),
      pass[SpendingForm, Option[SubjectId]](_.subject)
    ) { case ((account, category), (asset, amount), subject) => SimpleForm.Spending(account, category, asset, amount, subject) }

  private val income: Validator[IncomeForm, SimpleForm] =
    Validator(
      Validator(pass[IncomeForm, AccountId](_.account), pass[IncomeForm, AccountId](_.category))((_, _)),
      Validator(
        pass[IncomeForm, AssetId](_.asset),
        Validator.field("amount", (f: IncomeForm) => f.amount, PositiveAmount.constraint)
      )((_, _)),
      pass[IncomeForm, Option[SubjectId]](_.subject)
    ) { case ((account, category), (asset, amount), subject) => SimpleForm.Income(account, category, asset, amount, subject) }

  private val transfer: Validator[TransferForm, SimpleForm] =
    Validator(
      Validator(pass[TransferForm, AccountId](_.from), pass[TransferForm, AccountId](_.to))((_, _)),
      Validator(
        pass[TransferForm, AssetId](_.asset),
        Validator.field("amount", (f: TransferForm) => f.amount, PositiveAmount.constraint)
      )((_, _)),
      optionalFee[TransferForm](_.fee),
      pass[TransferForm, Option[SubjectId]](_.subject)
    ) { case ((from, to), (asset, amount), fee, subject) => SimpleForm.Transfer(from, to, asset, amount, fee, subject) }
      .ensure[TransferForm]("to", Rule.Unique)(f => f.from != f.to)

  private val exchange: Validator[ExchangeForm, SimpleForm] =
    Validator(
      Validator.nested("from", (f: ExchangeForm) => f.from, leg),
      Validator.nested("to", (f: ExchangeForm) => f.to, leg),
      optionalFee[ExchangeForm](_.fee),
      pass[ExchangeForm, Option[SubjectId]](_.subject)
    )(SimpleForm.Exchange.apply).ensure[ExchangeForm]("to.asset", Rule.Unique)(f => f.from.asset != f.to.asset)

  /** The form by its `kind`; the violations a form can produce are all listed for the documentation. */
  val form: Validator[SimpleFormBody, SimpleForm] =
    Validator(
      (spending.fields ++ income.fields ++ transfer.fields ++ exchange.fields).distinct,
      {
        case f: SpendingForm => spending.run(f)
        case f: IncomeForm   => income.run(f)
        case f: TransferForm => transfer.run(f)
        case f: ExchangeForm => exchange.run(f)
      }
    )

  val createSimple: Validator[SimpleEntryBody, SimpleEntryData] =
    Validator(
      header[SimpleEntryBody](_.datetime, _.description, _.tags),
      Validator.nested("form", (b: SimpleEntryBody) => b.form, form)
    )((h, f) => SimpleEntryData(h.datetime, h.description, h.tags, f))

  val updateSimple: Validator[UpdateSimpleEntryBody, (Int, SimpleEntryData)] =
    Validator(
      Validator.field("version", (b: UpdateSimpleEntryBody) => b.version, version),
      Validator(
        header[UpdateSimpleEntryBody](_.datetime, _.description, _.tags),
        Validator.nested("form", (b: UpdateSimpleEntryBody) => b.form, form)
      )((h, f) => SimpleEntryData(h.datetime, h.description, h.tags, f))
    )((v, data) => (v, data))

  private val limit  = Constraint.optional(Constraint.range(1, MaxLimit))
  private val ofList = Constraint.optional(Cursor.constraint[EntryKey])
  private val ofReg  = Constraint.optional(Cursor.constraint[RegisterKey])

  val list: Validator[EntriesQuery, EntriesFilter] =
    Validator(
      Validator.field("limit", (q: EntriesQuery) => q.page.limit, limit),
      Validator.field("cursor", (q: EntriesQuery) => q.page.cursor, ofList),
      LedgerFilterValidation.filter.contramap[EntriesQuery](_.filter)
    )((l, c, filter) => EntriesFilter(filter, PageRequest(l.getOrElse(DefaultLimit), c)))

  val balances: Validator[BalancesQuery, BalancesFilter] =
    Validator(
      Validator.field("at", (q: BalancesQuery) => q.at, Constraint.optional(instant)),
      Validator.field("account", (q: BalancesQuery) => q.account, Constraint.optional(idOf(AccountId)))
    )(BalancesFilter.apply)

  val register: Validator[RegisterQuery, RegisterFilter] =
    Validator(
      Validator.field("limit", (q: RegisterQuery) => q.page.limit, limit),
      Validator.field("cursor", (q: RegisterQuery) => q.page.cursor, ofReg),
      LedgerFilterValidation.filter.contramap[RegisterQuery](_.filter)
    )((l, c, filter) => RegisterFilter(filter, PageRequest(l.getOrElse(DefaultLimit), c)))
}
