package online.walletstate.wallets

import online.walletstate.common.ids.WalletId
import online.walletstate.wallets.api.{AssetId, AssetScope}
import online.walletstate.wallets.assets.domain.*
import online.walletstate.wallets.folders.domain.{FolderId, Positions}
import zio.test.*

object WalletAssetDomainSpec extends ZIOSpecDefault {

  private def wallet(n: Int, idx: Int, folder: Option[Int] = None): WalletAsset =
    WalletAsset(
      WalletId.fromLong(1L),
      AssetId.fromLong(n.toLong),
      AssetScope.Wallet,
      folder.map(f => FolderId.fromLong(f.toLong)),
      idx,
      None,
      None,
      isActive = true
    )

  private def numbered(as: List[WalletAsset]): Boolean = as.map(_.idx) == as.indices.toList

  private val genAssets: Gen[Any, List[WalletAsset]] = Gen.int(0, 12).map(n => (1 to n).toList.map(i => wallet(i, i - 1)))

  def spec = suite("Wallet asset domain")(
    test("display name is trimmed, 1 to 64 characters") {
      assertTrue(
        AssetDisplayName.from("  Гривня  ").map(_.value).contains("Гривня"),
        AssetDisplayName.from("x" * 64).isDefined,
        AssetDisplayName.from("x" * 65).isEmpty,
        AssetDisplayName.from("   ").isEmpty
      )
    },
    suite("ordering")(
      test("placing anywhere keeps the others in order and numbers 0..n-1") {
        check(genAssets, Gen.int(-3, 20), Gen.int(1, 12)) { (as, index, pick) =>
          val moved  = wallet(pick, 0)
          val placed = Positions.placeAt(as, moved, index)
          val at     = math.max(0, math.min(index, as.count(_.assetId != moved.assetId)))
          assertTrue(
            numbered(placed),
            placed.map(_.assetId).toSet == (as.map(_.assetId).toSet + moved.assetId),
            placed.lift(at).exists(_.assetId == moved.assetId),
            placed.filterNot(_.assetId == moved.assetId).map(_.assetId) == as.filterNot(_.assetId == moved.assetId).map(_.assetId)
          )
        }
      },
      test("renumber closes gaps") {
        val rest = Positions.renumber(List(wallet(1, 0), wallet(3, 2), wallet(4, 3)))
        assertTrue(numbered(rest), rest.map(_.assetId.toLong) == List(1L, 3L, 4L))
      },
      test("the list puts the top level first, then folders by id, each by position") {
        val listed = WalletAssetOrder.listing(
          List(wallet(1, 1, Some(7)), wallet(2, 0, Some(5)), wallet(3, 1), wallet(4, 0), wallet(5, 0, Some(7))).map(_ -> ())
        )
        assertTrue(listed.map(_._1.assetId.toLong) == List(4L, 3L, 2L, 5L, 1L))
      }
    )
  )
}
