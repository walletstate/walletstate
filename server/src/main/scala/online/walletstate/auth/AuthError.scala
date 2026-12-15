package online.walletstate.auth

import online.walletstate.common.errors.*

import scala.compiletime.constValueTuple
import scala.deriving.Mirror

/** Errors of the auth middleware, common to every user or wallet route rather than declared per endpoint. */
sealed trait AuthError extends AppError

object AuthError {
  case object NoToken extends AuthError, Unauthorized {
    def message: String = "Authentication token is missing"
  }

  case object TokenExpired extends AuthError, Unauthorized {
    def message: String = "Authentication token has expired"
  }

  case object TokenRevoked extends AuthError, Unauthorized {
    def message: String = "Authentication token was revoked by a password change"
  }

  case object InvalidToken extends AuthError, Unauthorized {
    def message: String = "Authentication token is invalid"
  }

  case object WalletContextRequired extends AuthError, Unauthorized {
    def message: String = "Enter a wallet first"
  }

  case object NotWalletMember extends AuthError, Forbidden {
    def message: String = "You are not a member of this wallet"
  }

  case object AdminRequired extends AuthError, Forbidden {
    def message: String = "This action needs the administrator role"
  }

  /** Every code, for the web client's common errors. */
  val codes: List[String] = {
    val m = summon[Mirror.SumOf[AuthError]]
    constValueTuple[m.MirroredElemLabels].toList.map(_.toString)
  }
}
