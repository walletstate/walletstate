package online.walletstate.wallets.management.domain

import online.walletstate.common.errors.Example
import online.walletstate.common.ids.{IdCompanion, UserId, WalletId}
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.ValueCompanion
import zio.*
import zio.schema.{DeriveSchema, Schema}

import java.security.SecureRandom
import java.time.{Duration, Instant}

opaque type WalletInviteId = Long
object WalletInviteId extends IdCompanion[WalletInviteId]

/** 12 characters of `A`-`Z` and `2`-`9` without `I` and `O`; letter case, spaces and hyphens are ignored on input. */
opaque type InviteCode = String

object InviteCode
    extends ValueCompanion[String, InviteCode](
      Constraint.text(
        minLength = 12,
        maxLength = 12,
        pattern = Some("inviteCode" -> "^[A-HJ-NP-Z2-9]{12}$".r),
        normalize = _.filterNot(c => c.isWhitespace || c == '-').toUpperCase
      )
    ) {
  given Example[InviteCode] = Example.of(from("K7MPQ2RTX9AB").get)

  private val Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  private val random   = new SecureRandom()

  /** A code from a secure random generator, not ZIO's `Random`: the code is what lets a stranger into a wallet. */
  val generate: UIO[InviteCode] = ZIO.succeed(from(Array.fill(12)(Alphabet.charAt(random.nextInt(Alphabet.length))).mkString).get)
}

final case class WalletInvite(id: WalletInviteId, walletId: WalletId, code: InviteCode, createdBy: UserId, validTo: Instant)

object WalletInvite {
  val Validity: Duration = Duration.ofHours(24)
}

/** What the creator sees of an invite. */
final case class InviteView(code: InviteCode, validTo: Instant)

object InviteView {
  given Schema[InviteView] = DeriveSchema.gen[InviteView]

  def of(invite: WalletInvite): InviteView = InviteView(invite.code, invite.validTo)
}

final case class JoinWallet(code: String)

object JoinWallet {
  given Schema[JoinWallet] = DeriveSchema.gen[JoinWallet]
}

object WalletRules {

  /** Only the Owner changes the name; sending the unchanged name is not a change. */
  def checkRename(role: WalletRole, current: WalletName, requested: WalletName): Either[NotWalletOwner, Unit] =
    Either.cond(role == WalletRole.Owner || current == requested, (), NotWalletOwner())
}
