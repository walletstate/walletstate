package online.walletstate.common.db

import zio.ZIO

import java.sql.SQLException

/** The constraint violations of Postgres that a service translates into domain errors. */
object SqlErrors {

  extension (e: SQLException) {
    def isUniqueViolation: Boolean     = e.getSQLState == "23505"
    def isForeignKeyViolation: Boolean = e.getSQLState == "23503"
  }

  extension [R, A](write: ZIO[R, SQLException, A]) {

    /** A unique violation fails with `error`; any other database error is a defect. */
    def failOnDuplicate[E](error: => E): ZIO[R, E, A] =
      write.catchAll(e => if (e.isUniqueViolation) ZIO.fail(error) else ZIO.die(e))
  }
}
