package online.walletstate.wallets

import online.walletstate.common.ids.WalletId
import online.walletstate.common.validation.{FieldViolation, Rule}
import online.walletstate.common.values.{TagInput, TagKey, TagValue, Tags}
import online.walletstate.icons.api.IconId
import online.walletstate.wallets.accounts.domain.*
import online.walletstate.wallets.accounts.domain.AccountOrder.folderKind
import online.walletstate.wallets.api.{AccountId, AccountName, AccountRole, AccountType}
import online.walletstate.wallets.folders.domain.{FolderKind, Positions}
import zio.test.*

object AccountDomainSpec extends ZIOSpecDefault {

  private def account(n: Int, idx: Int, folder: Option[Int] = None): Account =
    Account(
      AccountId.fromLong(n.toLong),
      WalletId.fromLong(1L),
      AccountType.Asset,
      None,
      folder.map(f => online.walletstate.wallets.folders.domain.FolderId.fromLong(f.toLong)),
      AccountName.from(s"a$n").get,
      Nil,
      None,
      Tags.empty,
      idx,
      isActive = true
    )

  private def numbered(as: List[Account]): Boolean = as.map(_.idx) == as.indices.toList

  private val genAccounts: Gen[Any, List[Account]] =
    Gen.int(0, 12).map(n => (1 to n).toList.map(i => account(i, i - 1)))

  private def tags(in: List[TagInput]) = Tags.validator[List[TagInput]](identity).run(in).toEither.left.map(_.toList)

  def spec = suite("Account domain")(
    suite("name")(
      test("trimmed, 1 to 64 characters") {
        assertTrue(
          AccountName.from("  Mono Black  ").map(_.value).contains("Mono Black"),
          AccountName.from("x" * 64).isDefined,
          AccountName.from("x" * 65).isEmpty,
          AccountName.from("  ").isEmpty
        )
      }
    ),
    suite("IconId")(
      test("64 lowercase hex characters, kept as sent") {
        assertTrue(
          IconId.from("a" * 64).isDefined,
          IconId.from("0123456789abcdef" * 4).isDefined,
          IconId.from("A" * 64).isEmpty,
          IconId.from("a" * 63).isEmpty,
          IconId.from("a" * 65).isEmpty,
          IconId.from(" " + "a" * 64).isEmpty,
          IconId.from("bank").isEmpty,
          IconId.from("g" * 64).isEmpty
        )
      }
    ),
    suite("Tags")(
      test("key and value are trimmed, 1 to 50 characters") {
        assertTrue(
          TagKey.from("  bank ").map(_.value).contains("bank"),
          TagKey.from("k" * 50).isDefined,
          TagKey.from("k" * 51).isEmpty,
          TagKey.from(" ").isEmpty,
          TagValue.from("v" * 50).isDefined,
          TagValue.from("v" * 51).isEmpty,
          TagValue.from("").isEmpty
        )
      },
      test("at most 20 tags, keys unique after trimming") {
        val many = (1 to 21).toList.map(i => TagInput(s"k$i", "v"))
        val ok   = (1 to 20).toList.map(i => TagInput(s"k$i", "v"))
        assertTrue(
          tags(ok).exists(_.toList.size == 20),
          tags(many) == Left(List(FieldViolation("tags", Rule.MaxLength(20)))),
          tags(List(TagInput("a", "1"), TagInput("b", "2"), TagInput(" a ", "3"))) == Left(List(FieldViolation("tags[2].key", Rule.Unique))),
          tags(List(TagInput("a", ""))) == Left(List(FieldViolation("tags[0].value", Rule.Required)))
        )
      },
      test("listed ordered by key") {
        val result = tags(List(TagInput("b", "2"), TagInput("a", "1"))).toOption.map(_.toList.map(t => TagKey.value(t.key)))
        assertTrue(result.contains(List("a", "b")))
      }
    ),
    suite("type")(
      test("decides the tree") {
        assertTrue(
          AccountType.Asset.folderKind == FolderKind.Accounts,
          AccountType.Liability.folderKind == FolderKind.Accounts,
          AccountType.Equity.folderKind == FolderKind.Accounts,
          AccountType.Income.folderKind == FolderKind.Income,
          AccountType.Expense.folderKind == FolderKind.Expense
        )
      },
      test("names") {
        assertTrue(
          AccountType.constraint.validate("Equity").toOption.contains(AccountType.Equity),
          AccountType.constraint.validate("Savings").toOption.isEmpty,
          AccountRole.values.toList == List(AccountRole.Conversion, AccountRole.Opening, AccountRole.Unsorted)
        )
      }
    ),
    suite("order")(
      test("placing at an index keeps the numbering without gaps") {
        check(genAccounts, Gen.int(-3, 20)) { (as, index) =>
          val moved  = account(99, 0)
          val placed = Positions.placeAt(as, moved, index)
          val at     = math.max(0, math.min(index, as.size))
          assertTrue(
            numbered(placed),
            placed.size == as.size + 1,
            placed(at).id == moved.id,
            placed.filterNot(_.id == moved.id).map(_.id) == as.map(_.id)
          )
        }
      },
      test("an account already in the folder is moved, not duplicated") {
        check(genAccounts.filter(_.nonEmpty), Gen.int(0, 20)) { (as, index) =>
          val moved  = as.head
          val placed = Positions.placeAt(as, moved, index)
          assertTrue(numbered(placed), placed.size == as.size, placed.map(_.id).toSet == as.map(_.id).toSet)
        }
      },
      test("renumbering after a departure closes the gap") {
        val rest = Positions.renumber(List(account(1, 0), account(3, 2), account(4, 3)))
        assertTrue(numbered(rest), rest.map(_.id.toLong) == List(1L, 3L, 4L))
      },
      test("listing: accounts tree, system accounts, income, expense") {
        def of(n: Int, tpe: AccountType, role: Option[AccountRole] = None) = account(n, 0).copy(`type` = tpe, role = role)
        val listed                                                         = AccountOrder.listing(
          List(of(1, AccountType.Expense), of(2, AccountType.Equity, Some(AccountRole.Opening)), of(3, AccountType.Income), of(4, AccountType.Asset))
        )
        assertTrue(listed.map(_.id.toLong) == List(4L, 2L, 3L, 1L))
      }
    )
  )
}
