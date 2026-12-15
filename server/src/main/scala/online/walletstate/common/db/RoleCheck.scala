package online.walletstate.common.db

import io.getquill.*
import zio.*

final case class PrivilegedDatabaseRole(role: String)
    extends Exception(
      s"Database role '$role' is a superuser or has BYPASSRLS, so row-level security would be bypassed. " +
        "Connect with a non-superuser role without BYPASSRLS."
    )

object RoleCheck {

  private final case class RoleInfo(role: String, privileged: Boolean)

  def verify: ZIO[WalletStateQuill, Throwable, Unit] =
    ZIO.serviceWithZIO[WalletStateQuill] { quill =>
      import quill.*
      run(
        quote(
          sql"""SELECT current_user::text AS role, (rolsuper OR rolbypassrls) AS privileged
                FROM pg_roles WHERE rolname = current_user""".as[Query[RoleInfo]]
        )
      ).flatMap {
        case RoleInfo(role, true) :: _ => ZIO.fail(PrivilegedDatabaseRole(role))
        case _                         => ZIO.unit
      }
    }
}
