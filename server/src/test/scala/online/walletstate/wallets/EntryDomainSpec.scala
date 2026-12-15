package online.walletstate.wallets

import online.walletstate.wallets.api.{AccountId, Amount, AssetId, EntryDescription, EntryId, EntryKind}
import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.common.validation.Rule
import online.walletstate.common.values.Tags

import online.walletstate.wallets.entries.domain.*
import online.walletstate.wallets.subjects.domain.SubjectId
import zio.test.*

import java.time.Instant
object EntryDomainSpec extends ZIOSpecDefault {

  private def acc(n: Int): AccountId         = AccountId.fromLong(n.toLong)
  private def ast(n: Int): AssetId           = AssetId.fromLong(n.toLong)
  private def amt(s: String): Amount         = Amount.from(s).get
  private def pos(s: String): PositiveAmount = PositiveAmount.from(s).get
  private def sbj(n: Int): SubjectId         = SubjectId.fromLong(n.toLong)

  private def posting(account: Int, asset: Int, amount: String, subject: Option[Int] = None): Posting =
    Posting(acc(account), ast(asset), amt(amount), subject.map(sbj), Tags.empty)

  private def entry(postings: List[Posting]): Entry =
    Entry(
      EntryId.fromLong(1L),
      WalletId.fromLong(1L),
      1,
      Instant.EPOCH,
      None,
      None,
      Tags.empty,
      UserId.fromLong(1L),
      Instant.EPOCH,
      postings
    )

  private val conversion = acc(99)

  private val genAmount: Gen[Any, PositiveAmount] =
    Gen.long(1L, 1000000000000L).zip(Gen.int(0, 6)).map((n, scale) => PositiveAmount.unchecked(BigDecimal(n, scale)))

  private val genAccount: Gen[Any, AccountId]         = Gen.int(1, 5).map(acc)
  private val genAsset: Gen[Any, AssetId]             = Gen.int(1, 3).map(ast)
  private val genFee: Gen[Any, Option[Fee]]           = Gen.option(genAccount.zip(genAmount).map(Fee.apply))
  private val genSubject: Gen[Any, Option[SubjectId]] = Gen.option(Gen.int(1, 3).map(sbj))

  private val genForm: Gen[Any, SimpleForm] = Gen.oneOf(
    genAccount.zip(genAccount).zip(genAsset).zip(genAmount).zip(genSubject).map { case (a, c, s, n, sub) => SimpleForm.Spending(a, c, s, n, sub) },
    genAccount.zip(genAccount).zip(genAsset).zip(genAmount).zip(genSubject).map { case (a, c, s, n, sub) => SimpleForm.Income(a, c, s, n, sub) },
    genAccount.zip(genAccount).zip(genAsset).zip(genAmount).zip(genFee).zip(genSubject).map { case (f, t, s, n, fee, sub) =>
      SimpleForm.Transfer(f, t, s, n, fee, sub)
    },
    genAccount
      .zip(genAsset)
      .zip(genAmount)
      .zip(genAccount.zip(genAsset).zip(genAmount))
      .zip(genFee)
      .zip(genSubject)
      .map { case (fa, fs, fn, (ta, ts, tn), fee, sub) => SimpleForm.Exchange(Leg(fa, fs, fn), Leg(ta, ts, tn), fee, sub) }
  )

  def spec = suite("Entry domain")(
    suite("values")(
      test("amount: non-zero, plain, at most 38 digits and 18 decimals") {
        assertTrue(
          Amount.from("810.74").map(_.value).contains(BigDecimal("810.74")),
          Amount.from("-0.000000000000000001").isDefined,
          Amount.from(" 5 ").isDefined,
          Amount.from("+5").isDefined,
          Amount.from("0").isEmpty,
          Amount.from("-0.00").isEmpty,
          Amount.from("1e3").isEmpty,
          Amount.from("1,5").isEmpty,
          Amount.from("").isEmpty,
          Amount.from("abc").isEmpty,
          Amount.from("0.0000000000000000001").isEmpty,
          Amount.from("1" * 38).isDefined,
          Amount.from("1" * 39).isEmpty,
          Amount.constraint.validate("0").toEither == Left(zio.NonEmptyChunk(Rule.NonZero)),
          Amount.constraint.validate("x").toEither == Left(zio.NonEmptyChunk(Rule.Pattern("decimal"))),
          Amount.constraint.validate("1" * 39).toEither == Left(zio.NonEmptyChunk(Rule.Pattern("amount")))
        )
      },
      test("form amount is positive") {
        assertTrue(PositiveAmount.from("1").isDefined, PositiveAmount.from("-1").isEmpty, PositiveAmount.from("0").isEmpty)
      },
      test("description is trimmed, 1 to 500 characters") {
        assertTrue(
          EntryDescription.from("  Продукти ").map(_.value).contains("Продукти"),
          EntryDescription.from("x" * 500).isDefined,
          EntryDescription.from("x" * 501).isEmpty,
          EntryDescription.from("  ").isEmpty
        )
      }
    ),
    suite("imbalances")(
      test("balanced postings leave none") {
        assertTrue(Ledger.imbalances(List(posting(1, 1, "-810.74"), posting(2, 1, "810.74"))).isEmpty)
      },
      test("every unbalanced asset is listed with its sum, in order of first appearance") {
        val found = Ledger.imbalances(
          List(posting(1, 2, "-5"), posting(1, 1, "-810.74"), posting(2, 1, "800"), posting(3, 3, "1"), posting(4, 3, "-1"), posting(5, 2, "2"))
        )
        assertTrue(found.map(i => i.asset.toLong -> i.sum.value) == List(2L -> BigDecimal(-3), 1L -> BigDecimal("-10.74")))
      },
      test("scale does not matter") {
        assertTrue(Ledger.imbalances(List(posting(1, 1, "-1.50"), posting(2, 1, "1.5"))).isEmpty)
      },
      test("38-digit amounts are summed exactly, in both directions") {
        val big   = "1" * 19 + "0" * 19
        val tiny  = "0." + "0" * 17 + "1"
        val off   = List(posting(1, 1, big), posting(2, 1, tiny), posting(3, 1, "-" + big))
        val exact = List(posting(1, 1, "9" * 20 + "." + "9" * 18), posting(2, 1, "-" + "9" * 20 + "." + "9" * 18))
        val wide  = Ledger.postings(
          SimpleForm.Transfer(acc(1), acc(2), ast(1), pos("9" * 20 + "." + "9" * 18), Some(Fee(acc(3), pos("0." + "0" * 17 + "1"))), None),
          conversion
        )
        assertTrue(
          Ledger.imbalances(off).map(_.sum.value) == List(BigDecimal(tiny)),
          Ledger.imbalances(exact).isEmpty,
          Ledger.imbalances(wide).isEmpty
        )
      },
      test("the sum per asset of a list with no imbalance is zero") {
        check(Gen.listOfBounded(2, 10)(Gen.int(1, 3).zip(Gen.long(1L, 100000L)))) { items =>
          val ps       = items.zipWithIndex.map { case ((asset, n), i) => posting(i + 1, asset, n.toString) }
          val balanced = ps ++ ps.map(p => p.copy(amount = Amount.unchecked(-p.amount.value)))
          assertTrue(Ledger.imbalances(balanced).isEmpty, balanced.groupMapReduce(_.asset)(_.amount.value)(Ledger.add).values.forall(_.signum == 0))
        }
      }
    ),
    suite("simple forms")(
      test("spending and income") {
        val s = Ledger.postings(SimpleForm.Spending(acc(1), acc(2), ast(1), pos("810.74"), None), conversion)
        val i = Ledger.postings(SimpleForm.Income(acc(1), acc(2), ast(1), pos("5"), None), conversion)
        assertTrue(
          s.map(p => p.account.toLong -> p.amount.value) == List(1L -> BigDecimal("-810.74"), 2L -> BigDecimal("810.74")),
          i.map(p => p.account.toLong -> p.amount.value) == List(2L -> BigDecimal(-5), 1L -> BigDecimal(5))
        )
      },
      test("transfer charges the fee on top") {
        val ps = Ledger.postings(SimpleForm.Transfer(acc(1), acc(2), ast(1), pos("100"), Some(Fee(acc(3), pos("2"))), None), conversion)
        assertTrue(ps.map(p => p.account.toLong -> p.amount.value) == List(1L -> BigDecimal(-102), 2L -> BigDecimal(100), 3L -> BigDecimal(2)))
      },
      test("exchange with a fee passes through the conversion account") {
        val ps = Ledger.postings(
          SimpleForm.Exchange(Leg(acc(1), ast(1), pos("91800")), Leg(acc(2), ast(2), pos("2000")), Some(Fee(acc(3), pos("100"))), None),
          conversion
        )
        assertTrue(
          ps.map(p => (p.account.toLong, p.asset.toLong, p.amount.value)) == List(
            (1L, 1L, BigDecimal(-91900)),
            (99L, 1L, BigDecimal(91800)),
            (99L, 2L, BigDecimal(-2000)),
            (2L, 2L, BigDecimal(2000)),
            (3L, 1L, BigDecimal(100))
          )
        )
      },
      test("every mapped form is balanced and has at least two postings") {
        check(genForm) { form =>
          val ps = Ledger.postings(form, conversion)
          assertTrue(Ledger.imbalances(ps).isEmpty, ps.size >= 2, ps.size <= Ledger.MaxPostings)
        }
      },
      test("the entry kind is the form's") {
        assertTrue(SimpleForm.Spending(acc(1), acc(2), ast(1), pos("1"), None).kind == EntryKind.Spending)
      }
    ),
    suite("subjects on simple forms")(
      test("a spending's subject goes on the category posting only") {
        val ps = Ledger.postings(SimpleForm.Spending(acc(1), acc(2), ast(1), pos("1200"), Some(sbj(7))), conversion)
        assertTrue(ps.map(_.subject) == List(None, Some(sbj(7))))
      },
      test("an income's subject goes on the category posting only") {
        val ps = Ledger.postings(SimpleForm.Income(acc(1), acc(2), ast(1), pos("5"), Some(sbj(7))), conversion)
        assertTrue(ps.map(_.subject) == List(Some(sbj(7)), None))
      },
      test("a transfer's subject goes on from, to and fee") {
        val ps = Ledger.postings(SimpleForm.Transfer(acc(1), acc(2), ast(1), pos("100"), Some(Fee(acc(3), pos("2"))), Some(sbj(7))), conversion)
        assertTrue(ps.map(_.subject) == List(Some(sbj(7)), Some(sbj(7)), Some(sbj(7))))
      },
      test("an exchange's subject skips the conversion legs") {
        val ps = Ledger.postings(
          SimpleForm.Exchange(Leg(acc(1), ast(1), pos("100")), Leg(acc(2), ast(2), pos("2")), Some(Fee(acc(3), pos("1"))), Some(sbj(7))),
          conversion
        )
        assertTrue(ps.map(p => p.account.toLong -> p.subject) ==
          List(1L -> Some(sbj(7)), 99L -> None, 99L -> None, 2L -> Some(sbj(7)), 3L -> Some(sbj(7))))
      },
      test("never on a conversion posting; on the category posting of a spending and an income; none without a subject") {
        check(genForm) { form =>
          val ps      = Ledger.postings(form, conversion)
          val subject = form match {
            case f: SimpleForm.Spending => f.subject
            case f: SimpleForm.Income   => f.subject
            case f: SimpleForm.Transfer => f.subject
            case f: SimpleForm.Exchange => f.subject
          }
          val categorySide = form match {
            case _: SimpleForm.Spending => List(ps(1))
            case _: SimpleForm.Income   => List(ps.head)
            case _                      => Nil
          }
          val otherSide = form match {
            case _: SimpleForm.Spending => List(ps.head)
            case _: SimpleForm.Income   => List(ps(1))
            case _                      => Nil
          }
          assertTrue(
            ps.filter(_.account == conversion).forall(_.subject.isEmpty),
            categorySide.forall(_.subject == subject),
            otherSide.forall(_.subject.isEmpty),
            subject.isDefined || ps.forall(_.subject.isEmpty),
            subject.isEmpty || ps.exists(_.subject == subject)
          )
        }
      }
    ),
    suite("references")(
      test("all distinct pairs on create") {
        val ps = List(posting(1, 1, "-1"), posting(2, 1, "1"), posting(1, 1, "-1"), posting(1, 2, "1"))
        assertTrue(Ledger.references(None, ps) == List((acc(1), ast(1)), (acc(2), ast(1)), (acc(1), ast(2))))
      },
      test("subjects: all distinct on create, only those not on the previous version on update") {
        val before = entry(List(posting(1, 1, "-1", Some(1)), posting(2, 1, "1", Some(2))))
        val next   = List(posting(1, 1, "-2", Some(2)), posting(2, 1, "2", Some(3)), posting(3, 1, "0.5", Some(3)), posting(3, 1, "-0.5"))
        assertTrue(
          Ledger.subjectReferences(None, next) == List(sbj(2), sbj(3)),
          Ledger.subjectReferences(Some(before), next) == List(sbj(3))
        )
      },
      test("only pairs not in the previous version on update") {
        val before = entry(List(posting(1, 1, "-1"), posting(2, 1, "1")))
        val next   = List(posting(1, 1, "-2"), posting(2, 1, "1"), posting(3, 1, "1"), posting(2, 2, "0.5"))
        assertTrue(Ledger.references(Some(before), next) == List((acc(3), ast(1)), (acc(2), ast(2))))
      }
    )
  )
}
