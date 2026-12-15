package online.walletstate.wallets.management.db

import io.getquill.*
import online.walletstate.common.db.PgOps.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.ids.{UserId, WalletId}
import online.walletstate.wallets.api.AssetId
import online.walletstate.wallets.management.domain.*
import zio.*

import java.sql.SQLException

trait WalletsQueries {
  val quill: WalletStateQuill
  import quill.*

  protected def insertWallet(w: Wallet): IO[SQLException, Unit] = run(query[Wallet].insertValue(lift(w))).unit

  protected def insertMember(m: WalletUser): IO[SQLException, Unit] = run(query[WalletUser].insertValue(lift(m))).unit

  protected def walletsOf(user: UserId): IO[SQLException, List[WalletSummary]] =
    run(
      query[WalletUser]
        .filter(_.userId == lift(user))
        .join(query[Wallet])
        .on(_.walletId == _.id)
        .map((m, w) => WalletSummary(w.id, w.name, m.role))
    ).map(_.sortBy(s => (s.name.value.toLowerCase, s.id.toLong)))

  protected def memberWallet(user: UserId, wallet: WalletId): IO[SQLException, Option[Wallet]] =
    run(
      query[WalletUser]
        .filter(m => m.userId == lift(user) && m.walletId == lift(wallet))
        .join(query[Wallet])
        .on(_.walletId == _.id)
        .map((_, w) => w)
    ).map(_.headOption)

  protected def roleOf(user: UserId, wallet: WalletId): IO[SQLException, Option[WalletRole]] =
    run(query[WalletUser].filter(m => m.userId == lift(user) && m.walletId == lift(wallet)).map(_.role)).map(_.headOption)

  protected def walletNames(ids: List[WalletId]): IO[SQLException, Map[WalletId, WalletName]] =
    run(query[Wallet].filter(w => w.id.anyOf(lift(ids.map(_.toLong)))).map(w => (w.id, w.name))).map(_.toMap)

  protected def walletById(wallet: WalletId): IO[SQLException, Option[Wallet]] =
    run(query[Wallet].filter(_.id == lift(wallet))).map(_.headOption)

  // NO KEY UPDATE still conflicts with another such lock but not with the key-share locks that wallet asset inserts take through their foreign key.
  protected def lockDisplayAsset(wallet: WalletId): IO[SQLException, Option[AssetId]] =
    run(
      quote(
        sql"SELECT display_asset_id FROM wallets WHERE id = ${lift(wallet)} FOR NO KEY UPDATE"
          .as[Query[Option[AssetId]]]
      )
    ).map(_.headOption.flatten)

  protected def updateWalletRow(wallet: WalletId, data: WalletUpdate): IO[SQLException, Unit] =
    run(
      query[Wallet]
        .filter(_.id == lift(wallet))
        .update(_.name -> lift(data.name), _.zone -> lift(data.zone), _.displayAssetId -> lift(data.displayAsset))
    ).unit
}
