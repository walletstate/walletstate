package online.walletstate.wallets

import online.walletstate.wallets.management.domain.*
import zio.test.*

object InviteDomainSpec extends ZIOSpecDefault {

  private def name(s: String): WalletName = WalletName.from(s).get

  def spec =
    suite("Invite codes and the rename rule")(
      test("a code ignores case, spaces and hyphens") {
        assertTrue(
          InviteCode.from("k7mp-q2rt-x9ab").map(InviteCode.value).contains("K7MPQ2RTX9AB"),
          InviteCode.from(" K7MP Q2RT\tX9AB ").map(InviteCode.value).contains("K7MPQ2RTX9AB"),
          InviteCode.from("K7MPQ2RTX9AB").isDefined
        )
      },
      test("a code of the wrong length or with a symbol outside the alphabet is refused") {
        assertTrue(
          InviteCode.from("abc").isEmpty,
          InviteCode.from("K7MPQ2RTX9A").isEmpty,
          InviteCode.from("K7MPQ2RTX9ABC").isEmpty,
          InviteCode.from("K7MPQ2RTX9AI").isEmpty,
          InviteCode.from("K7MPQ2RTX9AO").isEmpty,
          InviteCode.from("K7MPQ2RTX9A0").isEmpty,
          InviteCode.from("K7MPQ2RTX9A1").isEmpty,
          InviteCode.from("K7MPQ2RTX9A_").isEmpty,
          InviteCode.from("").isEmpty
        )
      },
      test("a generated code has 12 symbols of the alphabet and never repeats") {
        for {
          codes <- zio.ZIO.foreach(1 to 200)(_ => InviteCode.generate)
          texts = codes.map(InviteCode.value)
        } yield assertTrue(texts.forall(_.matches("^[A-HJ-NP-Z2-9]{12}$")), texts.distinct.size == 200)
      },
      test("every symbol of the alphabet turns up in generated codes") {
        for {
          codes <- zio.ZIO.foreach(1 to 400)(_ => InviteCode.generate)
          seen = codes.flatMap(InviteCode.value(_)).toSet
        } yield assertTrue(seen == "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".toSet, seen.size == 32)
      },
      test("the Owner renames; a member only keeps the name") {
        assertTrue(
          WalletRules.checkRename(WalletRole.Owner, name("Домашній"), name("Сімейний")).isRight,
          WalletRules.checkRename(WalletRole.Member, name("Домашній"), name("Домашній")).isRight,
          WalletRules.checkRename(WalletRole.Member, name("Домашній"), name("Сімейний")) == Left(NotWalletOwner())
        )
      }
    )
}
