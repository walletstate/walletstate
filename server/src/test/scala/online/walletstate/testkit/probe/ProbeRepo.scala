package online.walletstate.testkit.probe

import io.getquill.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.WalletId
import zio.*

import java.sql.SQLException

final case class RlsProbe(walletId: WalletId, id: ProbeId, name: String)

final case class ProbeNote(id: ProbeId, label: String)

object ProbeRepo {

  def insert(p: RlsProbe): ZIO[WalletStateQuill, SQLException, Unit] =
    ZIO.serviceWithZIO[WalletStateQuill] { q =>
      import q.*
      run(query[RlsProbe].insertValue(lift(p))).unit
    }

  def all: ZIO[WalletStateQuill, SQLException, List[RlsProbe]] =
    ZIO.serviceWithZIO[WalletStateQuill] { q =>
      import q.*
      run(query[RlsProbe].sortBy(_.id))
    }

  def insertNote(n: ProbeNote): ZIO[WalletStateQuill, SQLException, Unit] =
    ZIO.serviceWithZIO[WalletStateQuill] { q =>
      import q.*
      run(query[ProbeNote].insertValue(lift(n))).unit
    }

  def noteById(id: ProbeId): ZIO[WalletStateQuill, SQLException, Option[ProbeNote]] =
    ZIO.serviceWithZIO[WalletStateQuill] { q =>
      import q.*
      run(query[ProbeNote].filter(_.id == lift(id))).map(_.headOption)
    }

  def catalog(sqlText: String): ZIO[WalletStateQuill, Throwable, List[String]] =
    ZIO.serviceWithZIO[WalletStateQuill] { q =>
      ZIO.attemptBlocking {
        val conn = q.ds.getConnection
        try {
          val rs  = conn.createStatement().executeQuery(sqlText)
          val out = List.newBuilder[String]
          while (rs.next()) out += rs.getString(1)
          out.result()
        } finally conn.close()
      }
    }
}
