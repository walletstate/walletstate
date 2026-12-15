package online.walletstate.wallets.assets.db

import io.getquill.*
import online.walletstate.common.db.PgOps.*
import online.walletstate.common.db.WalletStateQuill
import online.walletstate.common.paging.Direction
import online.walletstate.wallets.api.*
import zio.*

import java.sql.SQLException

trait AssetsQueries {
  val quill: WalletStateQuill
  import quill.*

  given MappedEncoding[Map[IdentifierKey, IdentifierValue], JsonbValue[Map[String, String]]] =
    MappedEncoding(m => JsonbValue(m.map((k, v) => k.value -> v.value)))
  given MappedEncoding[JsonbValue[Map[String, String]], Map[IdentifierKey, IdentifierValue]] =
    MappedEncoding { j =>
      def stored[A](raw: String, value: Option[A]): A = value.getOrElse(throw new IllegalStateException(s"Invalid stored identifier $raw"))
      j.value.map((k, v) => stored(k, IdentifierKey.from(k)) -> stored(v, IdentifierValue.from(v)))
    }

  // The tables of other areas are read through the columns the checks need.
  private inline def bondTermRefs  = quote(querySchema[BondTermsRef]("bond_terms"))
  private inline def distributions = quote(querySchema[DistributionRef]("distributions"))
  private inline def paymentRefs   = quote(querySchema[DistributionPaymentRef]("distribution_payments"))
  private inline def settingsRefs  = quote(querySchema[HoldingSettingsRef]("holding_settings"))

  /** Whether the asset has bond terms or distributions, or is the link of a subject with holding settings; only what the transaction sees. */
  protected def holdsSecurityData(id: AssetId): IO[SQLException, Boolean] =
    run(bondTermRefs.filter(_.assetId == lift(id)).map(_.assetId).take(1)).map(_.nonEmpty).flatMap {
      case true  => ZIO.succeed(true)
      case false =>
        run(distributions.filter(_.assetId == lift(id)).map(_.assetId).take(1)).map(_.nonEmpty).flatMap {
          case true  => ZIO.succeed(true)
          case false => run(settingsRefs.filter(_.assetId == lift(id)).map(_.assetId).take(1)).map(_.nonEmpty)
        }
    }

  /** Whether the asset is the face asset of any bond terms the transaction sees. */
  protected def usedAsFaceAsset(id: AssetId): IO[SQLException, Boolean] =
    run(bondTermRefs.filter(_.faceAssetId == lift(id)).map(_.assetId).take(1)).map(_.nonEmpty)

  /** Whether the asset is the payment asset of any distributions the transaction sees. */
  protected def usedAsPaymentAsset(id: AssetId): IO[SQLException, Boolean] =
    run(paymentRefs.filter(_.paymentAssetId == lift(id)).map(_.paymentAssetId).take(1)).map(_.nonEmpty)

  protected def insertAsset(a: Asset): IO[SQLException, Unit] = run(query[Asset].insertValue(lift(a))).unit

  protected def updateAsset(a: Asset): IO[SQLException, Unit] =
    run(
      query[Asset]
        .filter(_.id == lift(a.id))
        .update(
          _.`type`      -> lift(a.`type`),
          _.ticker      -> lift(a.ticker),
          _.name        -> lift(a.name),
          _.symbol      -> lift(a.symbol),
          _.scale       -> lift(a.scale),
          _.identifiers -> lift(a.identifiers),
          _.iconId      -> lift(a.iconId),
          _.isActive    -> lift(a.isActive)
        )
    ).unit

  protected def assetById(id: AssetId): IO[SQLException, Option[Asset]] =
    run(query[Asset].filter(_.id == lift(id))).map(_.headOption)

  /**
   * Up to `limit + 1` assets with their `lower(ticker)` past the cursor in its direction (descending when reading backward); what is visible is up to
   * RLS.
   */
  protected def findAssets(f: AssetFilter): IO[SQLException, List[(Asset, String)]] = {
    val pattern  = f.q.fold("")(q => "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%")
    val hasQ     = f.q.isDefined
    val q        = f.q.getOrElse("")
    val types    = f.types.map(_.toString)
    val hasTypes = types.nonEmpty
    val hasScope = f.scope.isDefined
    val scope    = f.scope.getOrElse(AssetScope.Global)
    val fetch    = f.page.limit + 1
    val key      = f.page.cursor.map(_.key)
    val hasKey   = key.isDefined
    val sortKey  = key.fold("")(_.sortKey)
    val keyId    = key.fold(AssetId.fromLong(0L))(_.id)
    val backward = f.page.cursor.exists(_.direction == Direction.Backward)

    inline def matching = quote(
      query[Asset].filter(a =>
        (!lift(hasScope) || a.scope == lift(scope)) &&
          (lift(f.includeRetired) || a.isActive) &&
          (!lift(hasTypes) || a.`type`.anyOfText(lift(types))) &&
          (!lift(hasQ) || a.ticker.ilike(lift(pattern)) || a.name.ilike(lift(pattern)) || a.identifiers.hasValue(lift(q)))
      )
    )

    if (backward)
      run(
        quote(
          matching
            .filter(a => before(a.ticker.lower, a.id)(lift(sortKey), lift(keyId)))
            .sortBy(a => (a.ticker.lower, a.id))(using Ord(Ord.desc, Ord.desc))
            .take(lift(fetch))
            .map(a => (a, a.ticker.lower))
        )
      )
    else
      run(
        quote(
          matching
            .filter(a => !lift(hasKey) || after(a.ticker.lower, a.id)(lift(sortKey), lift(keyId)))
            .sortBy(a => (a.ticker.lower, a.id))(using Ord(Ord.asc, Ord.asc))
            .take(lift(fetch))
            .map(a => (a, a.ticker.lower))
        )
      )
  }

  protected def assetsByIds(ids: List[AssetId]): IO[SQLException, List[Asset]] =
    if (ids.isEmpty) ZIO.succeed(Nil)
    else run(query[Asset].filter(a => liftQuery(ids).contains(a.id)))

  /** The ids among `ids` of assets RLS shows. */
  protected def visibleAssetIds(ids: List[AssetId]): IO[SQLException, List[AssetId]] =
    if (ids.isEmpty) ZIO.succeed(Nil)
    else run(query[Asset].filter(a => liftQuery(ids).contains(a.id)).map(_.id))

  /** The ids among `ids` of active global assets. */
  protected def activeGlobalAssetIds(ids: List[AssetId]): IO[SQLException, List[AssetId]] =
    if (ids.isEmpty) ZIO.succeed(Nil)
    else run(query[Asset].filter(a => liftQuery(ids).contains(a.id) && a.scope == lift(AssetScope.Global) && a.isActive).map(_.id))

  protected def activeGlobalByIdentifier(key: IdentifierKey, value: IdentifierValue): IO[SQLException, Option[AssetId]] =
    run(
      query[Asset]
        .filter(a => a.scope == lift(AssetScope.Global) && a.isActive && a.identifiers.hasPair(lift(key.value), lift(value.value)))
        .sortBy(_.id)
        .take(1)
        .map(_.id)
    ).map(_.headOption)

  /** Serializes global catalogue writes, so two admins cannot take the same identifier at once. */
  protected def lockGlobalCatalogue: IO[SQLException, Unit] =
    run(quote(sql"SELECT 1 FROM (SELECT pg_advisory_xact_lock(${lift(AssetsQueries.GlobalLockKey)})) AS locked".as[Query[Int]])).unit

  /** The first of the identifiers that another global asset (retired included) already holds. */
  protected def takenIdentifier(
      identifiers: List[(IdentifierKey, IdentifierValue)],
      except: Option[AssetId]
  ): IO[SQLException, Option[(IdentifierKey, IdentifierValue)]] = {
    val hasExcept = except.isDefined
    val exceptId  = except.getOrElse(AssetId.fromLong(0L))
    ZIO.foldLeft(identifiers)(Option.empty[(IdentifierKey, IdentifierValue)]) {
      case (found @ Some(_), _) => ZIO.succeed(found)
      case (None, (key, value)) =>
        run(
          query[Asset]
            .filter(a =>
              a.scope == lift(AssetScope.Global) && a.identifiers.hasPair(lift(key.value), lift(value.value)) &&
                (!lift(hasExcept) || a.id != lift(exceptId))
            )
            .take(1)
            .map(_.id)
        ).map(_.headOption.map(_ => key -> value))
    }
  }
}

object AssetsQueries {
  val GlobalLockKey: Long = 7350001L
}
