package online.walletstate.common

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.WalletStateEndpoints.*
import online.walletstate.common.validation.*
import online.walletstate.common.validation.Rule.*
import online.walletstate.testkit.TestHttp
import online.walletstate.testkit.probe.ProbeLocked
import zio.*
import zio.http.*
import zio.http.endpoint.Endpoint
import zio.http.endpoint.openapi.OpenAPIGen
import zio.schema.codec.JsonCodec
import zio.schema.{DeriveSchema, Schema}
import zio.test.*

object ValidationSpec extends ZIOSpecDefault {

  final case class Posting(account: String, amount: BigDecimal)
  final case class Period(from: String, to: String)
  final case class Entry(title: String, tags: List[String], period: Period, postings: List[Posting])

  object Entry {
    given Schema[Entry] = DeriveSchema.gen[Entry]
  }

  final case class Signup(password: String, repeatPassword: String, invite: String)

  object Signup {
    given Schema[Signup] = DeriveSchema.gen[Signup]
  }

  private val title = Constraint.text(maxLength = 20)

  private val posting: Validator[Posting, Posting] = Validator(
    Validator.field("account", (p: Posting) => p.account, title),
    Validator.field("amount", (p: Posting) => p.amount, Constraint.nonZero[BigDecimal])
  )(Posting.apply)

  private val period: Validator[Period, Period] = Validator(
    Validator.field("from", (p: Period) => p.from, Constraint.text(maxLength = 10)),
    Validator.field("to", (p: Period) => p.to, Constraint.text(maxLength = 10))
  )(Period.apply)

  private val entry: Validator[Entry, Entry] = Validator(
    Validator.field("title", (e: Entry) => e.title, title),
    Validator.eachValue("tags", (e: Entry) => e.tags, Constraint.text(maxLength = 5)),
    Validator.nested("period", (e: Entry) => e.period, period),
    Validator(
      Validator.field("postings", (e: Entry) => e.postings, Constraint.size[Posting](minLength = 2)),
      Validator.each("postings", (e: Entry) => e.postings, posting)
    )((_, items) => items)
  )(Entry.apply)

  private val validEntry =
    Entry("Lunch", List("food"), Period("2026-01-01", "2026-01-31"), List(Posting("Card", BigDecimal(-10)), Posting("Food", BigDecimal(10))))

  private def violations[A](v: Validator[A, ?], in: A): List[FieldViolation] =
    v.run(in).toEither.fold(_.toList, _ => Nil)

  private def failure[R, E, A](effect: ZIO[R, E, A]): ZIO[R, Nothing, Option[E]] = effect.flip.option

  def spec = suite("Validation")(
    suite("Constraint.text")(
      test("blank after trimming is required; then length, then the named pattern") {
        val username = Constraint.text(minLength = 3, maxLength = 8, pattern = Some("username" -> "^[a-z]+$".r))
        assertTrue(
          username.validate("   ").toEither.left.map(_.toList) == Left(List(Required)),
          username.validate("ab").toEither.left.map(_.toList) == Left(List(MinLength(3))),
          username.validate("abcdefghi").toEither.left.map(_.toList) == Left(List(MaxLength(8))),
          username.validate("ab1").toEither.left.map(_.toList) == Left(List(Pattern("username"))),
          username.validate("  abc  ").toEither == Right("abc")
        )
      },
      test("the value is normalized before the rules") {
        val lower = Constraint.text(maxLength = 5, normalize = _.trim.toLowerCase)
        assertTrue(
          lower.validate(" ABC ").toEither == Right("abc"),
          Constraint.text(maxLength = 5, normalize = identity).validate(" a ").toEither == Right(" a ")
        )
      },
      test("rules are listed in the order they are checked; minLength 1 is only required") {
        assertTrue(
          Constraint.text(minLength = 3, maxLength = 8, pattern = Some("code" -> ".*".r)).rules ==
            List(Required, MinLength(3), MaxLength(8), Pattern("code")),
          Constraint.text(maxLength = 8).rules == List(Required, MaxLength(8))
        )
      },
      test("map keeps the rules and transforms the valid value") {
        val length = Constraint.text(maxLength = 5).map(_.length)
        assertTrue(length.rules == List(Required, MaxLength(5)), length.validate(" abc ").toEither == Right(3))
      }
    ),
    suite("other constraints")(
      test("list size") {
        val atLeastOne = Constraint.size[Int](minLength = 1)
        val two        = Constraint.size[Int](minLength = 2, maxLength = 3)
        assertTrue(
          atLeastOne.validate(Nil).toEither.left.map(_.toList) == Left(List(Required)),
          two.validate(List(1)).toEither.left.map(_.toList) == Left(List(MinLength(2))),
          two.validate(List(1, 2, 3, 4)).toEither.left.map(_.toList) == Left(List(MaxLength(3))),
          two.validate(List(1, 2)).toEither == Right(List(1, 2)),
          two.rules == List(MinLength(2), MaxLength(3))
        )
      },
      test("sign of a number, zero compared numerically") {
        assertTrue(
          Constraint.positive[Int].validate(0).toEither.left.map(_.toList) == Left(List(Positive)),
          Constraint.positive[Int].validate(1).toEither == Right(1),
          Constraint.negative[Long].validate(1L).toEither.left.map(_.toList) == Left(List(Negative)),
          Constraint.negative[Long].validate(-1L).toEither == Right(-1L),
          Constraint.nonZero[BigDecimal].validate(BigDecimal("0.00")).toEither.left.map(_.toList) == Left(List(NonZero)),
          Constraint.nonZero[BigDecimal].validate(BigDecimal("0.01")).isSuccess
        )
      },
      test("one of the given values") {
        val currency = Constraint.oneOf("UAH", "USD")
        assertTrue(
          currency.validate(" USD ").toEither == Right("USD"),
          currency.validate("EUR").toEither.left.map(_.toList) == Left(List(OneOf(List("UAH", "USD"))))
        )
      }
    ),
    suite("Validator")(
      test("a valid body becomes the command") {
        assertTrue(entry.run(validEntry).toEither == Right(validEntry))
      },
      test("every invalid field is reported at once, with paths into nested objects and list elements") {
        val bad = Entry(
          "   ",
          List("food", "far-too-long"),
          Period("", "2026-01-31"),
          List(Posting("Card", BigDecimal(0)), Posting("", BigDecimal(10)))
        )
        assertTrue(
          violations(entry, bad) == List(
            FieldViolation("title", Required),
            FieldViolation("tags[1]", MaxLength(5)),
            FieldViolation("period.from", Required),
            FieldViolation("postings[0].amount", NonZero),
            FieldViolation("postings[1].account", Required)
          )
        )
      },
      test("a rule on the list itself is reported with its elements' rules") {
        assertTrue(
          violations(entry, validEntry.copy(postings = List(Posting("", BigDecimal(1))))) == List(
            FieldViolation("postings", MinLength(2)),
            FieldViolation("postings[0].account", Required)
          )
        )
      },
      test("fields document every possible violation, list elements written name[]") {
        assertTrue(
          entry.fields == List(
            FieldViolation("title", Required),
            FieldViolation("title", MaxLength(20)),
            FieldViolation("tags[]", Required),
            FieldViolation("tags[]", MaxLength(5)),
            FieldViolation("period.from", Required),
            FieldViolation("period.from", MaxLength(10)),
            FieldViolation("period.to", Required),
            FieldViolation("period.to", MaxLength(10)),
            FieldViolation("postings", MinLength(2)),
            FieldViolation("postings[].account", Required),
            FieldViolation("postings[].account", MaxLength(20)),
            FieldViolation("postings[].amount", NonZero)
          )
        )
      },
      test("validate fails with ValidationFailed listing the violations") {
        for {
          ok     <- entry.validate(validEntry)
          failed <- failure(entry.validate(validEntry.copy(title = "")))
        } yield assertTrue(ok == validEntry, failed.contains(ValidationFailed(List(FieldViolation("title", Required)))))
      }
    ),
    suite("rules over several fields")(
      test("a cross-field rule is reported on its field together with the field rules, and documented") {
        val signup = Validator(
          Validator.field("password", (s: Signup) => s.password, Constraint.text(minLength = 8, maxLength = 128, normalize = identity)),
          Validator.field("invite", (s: Signup) => s.invite, Constraint.text(maxLength = 10))
        )((password, _) => password).ensure("repeatPassword", Matches("password"))(s => s.repeatPassword == s.password)
        assertTrue(
          violations(signup, Signup("short", "other", "")) == List(
            FieldViolation("password", MinLength(8)),
            FieldViolation("invite", Required),
            FieldViolation("repeatPassword", Matches("password"))
          ),
          violations(signup, Signup("long enough", "long enough", "code")).isEmpty,
          signup.fields.last == FieldViolation("repeatPassword", Matches("password"))
        )
      }
    ),
    suite("rules that need an effect")(
      test("an effectful rule runs with the others, can use the environment and is documented") {
        val known = Validator(Validator.field("invite", (s: Signup) => s.invite, Constraint.text(maxLength = 10)))(identity)
          .ensureZIO("invite", OneOf(List("known invite")))(s => ZIO.serviceWith[Set[String]](_.contains(s.invite.trim)))
          .ensure("repeatPassword", Matches("password"))(s => s.repeatPassword == s.password)
        val run = (s: Signup) => failure(known.validate(s)).provide(ZLayer.succeed(Set("abc")))
        for {
          unknown <- run(Signup("p", "q", "zzz"))
          blank   <- run(Signup("p", "p", ""))
          ok      <- known.validate(Signup("p", "p", "abc")).provide(ZLayer.succeed(Set("abc")))
        } yield assertTrue(
          unknown.contains(
            ValidationFailed(List(FieldViolation("invite", OneOf(List("known invite"))), FieldViolation("repeatPassword", Matches("password"))))
          ),
          blank.map(_.fields).contains(List(FieldViolation("invite", Required), FieldViolation("invite", OneOf(List("known invite"))))),
          ok == "abc",
          known.fields.map(_.rule) == List(Required, MaxLength(10), OneOf(List("known invite")), Matches("password"))
        )
      },
      test("the lookup runs once per validation") {
        for {
          calls <- Ref.make(0)
          v = Validator(Validator.field("invite", (s: Signup) => s.invite, Constraint.text(maxLength = 10)))(identity)
            .ensureZIO("invite", OneOf(Nil))(_ => calls.update(_ + 1).as(true))
          _ <- v.validate(Signup("p", "p", "abc"))
          n <- calls.get
        } yield assertTrue(n == 1)
      }
    ),
    suite("on the wire")(
      test("ValidationFailed is a list of fields, each with the rule's kind and parameters") {
        val json = JsonCodec
          .jsonEncoder(summon[Schema[ValidationFailed]])
          .encodeJson(ValidationFailed(List(
            FieldViolation("name", MinLength(3)),
            FieldViolation("again", Matches("name")),
            FieldViolation("x", Required)
          )))
          .toString
        assertTrue(
          json ==
            """{"fields":[{"field":"name","rule":{"kind":"minLength","minLength":3}},{"field":"again","rule":{"kind":"matches","field":"name"}},{"field":"x","rule":{"kind":"required"}}]}"""
        )
      },
      test("an endpoint that validates answers 400 ValidationFailed and keeps its business errors") {
        val signup = Validator(Validator.field("invite", (s: Signup) => s.invite, Constraint.text(maxLength = 3)))(identity)
        val ep     = Endpoint(RoutePattern.POST / "signup")
          .walletStateEndpoint("Test")
          .in[Signup]
          .out[String]
          .errors[ProbeLocked]
          .validates(signup)
        val routes =
          Routes(ep.implement(body => signup.validate(body).flatMap(invite => if (invite == "x") ZIO.fail(ProbeLocked()) else ZIO.succeed(invite))))
        val post = (invite: String) =>
          TestHttp.run(
            routes,
            Request.post(TestHttp.url("/signup"), Body.fromString(s"""{"password":"p","repeatPassword":"p","invite":"$invite"}"""))
          )
        for {
          invalid <- post("toolong")
          locked  <- post("x")
          ok      <- post("abc")
        } yield assertTrue(
          invalid.status == Status.BadRequest,
          invalid.str("error").contains("ValidationFailed"),
          invalid.at("details", "fields").map(_.toString).contains("""[{"field":"invite","rule":{"kind":"maxLength","maxLength":3}}]"""),
          locked.status == Status.Forbidden,
          locked.str("error").contains("ProbeLocked"),
          ok.status == Status.Ok
        )
      },
      test("the endpoint's OpenAPI example lists every violation its fields can produce") {
        val signup = Validator(Validator.field("invite", (s: Signup) => s.invite, Constraint.text(maxLength = 3)))(identity)
          .ensure("repeatPassword", Matches("password"))(s => s.repeatPassword == s.password)
        val doc = OpenAPIGen.fromEndpoints("t", "0", Endpoint(RoutePattern.POST / "signup").in[Signup].out[String].validates(signup)).toJson
        assertTrue(
          doc.contains(""""field":"invite","rule":{"kind":"required"}"""),
          doc.contains(""""field":"invite","rule":{"kind":"maxLength","maxLength":3}"""),
          doc.contains(""""field":"repeatPassword","rule":{"kind":"matches","field":"password"}""")
        )
      }
    )
  )

}
