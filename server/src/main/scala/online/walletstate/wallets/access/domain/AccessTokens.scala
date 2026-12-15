package online.walletstate.wallets.access.domain

import online.walletstate.auth.AccessScope
import online.walletstate.common.errors.Example
import online.walletstate.common.ids.{IdCompanion, UserId, WalletId}
import online.walletstate.common.validation.{Constraint, Rule}
import online.walletstate.common.values.ValueCompanion
import zio.prelude.Validation
import zio.schema.{DeriveSchema, Schema}

import java.time.{Duration, Instant}

opaque type AccessTokenId = Long
object AccessTokenId extends IdCompanion[AccessTokenId]

opaque type AccessTokenName = String

object AccessTokenName extends ValueCompanion[String, AccessTokenName](Constraint.text(maxLength = 64)) {
  given Example[AccessTokenName] = Example.of(from("Claude Code").get)
}

/** The lifetimes a token can be created with, in days; no lifetime is a token that does not expire. */
object AccessTokenExpiry {
  val Days: List[Int] = List(30, 90, 365)

  val constraint: Constraint[Option[Int], Option[Int]] = new Constraint[Option[Int], Option[Int]] {
    val rules: List[Rule]                                         = List(Rule.OneOf(Days.map(_.toString)))
    def validate(raw: Option[Int]): Validation[Rule, Option[Int]] =
      if (raw.forall(Days.contains)) Validation.succeed(raw) else Validation.fail(rules.head)
  }

  def expiresAt(now: Instant, days: Option[Int]): Option[Instant] = days.map(d => now.plus(Duration.ofDays(d.toLong)))
}

object AccessTokens {

  /** How many tokens one user holds. */
  val Limit: Int = 20

  /** `lastUsedAt` is updated at most once in this time. */
  val UsePrecision: Duration = Duration.ofMinutes(1)
}

final case class AccessToken(
    id: AccessTokenId,
    userId: UserId,
    walletId: WalletId,
    name: AccessTokenName,
    scope: AccessScope,
    hint: String,
    createdAt: Instant,
    expiresAt: Option[Instant],
    lastUsedAt: Option[Instant]
) {
  def expired(now: Instant): Boolean = expiresAt.exists(!_.isAfter(now))
}

/** A valid `CreateAccessToken`. */
final case class NewAccessToken(name: AccessTokenName, walletId: WalletId, scope: AccessScope, expiresInDays: Option[Int])

final case class CreateAccessToken(name: String, walletId: WalletId, scope: AccessScope, expiresInDays: Option[Int])

object CreateAccessToken {
  given Schema[CreateAccessToken] = DeriveSchema.gen[CreateAccessToken]
}

/** A token as its owner sees it; the secret is never part of it. */
final case class AccessTokenView(
    id: AccessTokenId,
    name: AccessTokenName,
    walletId: WalletId,
    walletName: String,
    scope: AccessScope,
    hint: String,
    createdAt: Instant,
    expiresAt: Option[Instant],
    lastUsedAt: Option[Instant],
    expired: Boolean
)

object AccessTokenView {
  given Schema[AccessTokenView] = DeriveSchema.gen[AccessTokenView]

  def of(token: AccessToken, walletName: String, now: Instant): AccessTokenView =
    AccessTokenView(
      token.id,
      token.name,
      token.walletId,
      walletName,
      token.scope,
      token.hint,
      token.createdAt,
      token.expiresAt,
      token.lastUsedAt,
      token.expired(now)
    )
}

/** The answer to a creation: the token and its secret, shown only this once. */
final case class CreatedAccessToken(token: AccessTokenView, secret: String)

object CreatedAccessToken {
  given Schema[CreatedAccessToken] = DeriveSchema.gen[CreatedAccessToken]
}
