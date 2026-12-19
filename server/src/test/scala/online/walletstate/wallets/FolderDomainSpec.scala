package online.walletstate.wallets

import online.walletstate.wallets.api.FolderId
import online.walletstate.common.ids.WalletId
import online.walletstate.wallets.folders.domain.*
import zio.test.*

object FolderDomainSpec extends ZIOSpecDefault {

  private def fid(n: Int): FolderId = FolderId.fromLong(n.toLong)

  private def name(n: Int): FolderName = FolderName.from(s"f$n").get

  private def folder(n: Int, parent: Option[Int], idx: Int, kind: FolderKind = FolderKind.Accounts): Folder =
    Folder(fid(n), WalletId.fromLong(1L), kind, parent.map(fid), name(n), idx)

  // 1 { 2 { 4 { 5 } }, 3 }, 6
  private val sample = FolderTree.of(
    List(folder(1, None, 0), folder(6, None, 1), folder(2, Some(1), 0), folder(3, Some(1), 1), folder(4, Some(2), 0), folder(5, Some(4), 0))
  )

  private def numbered(t: FolderTree): Boolean =
    t.ordered.groupBy(_.parentId).values.forall(g => g.map(_.idx).sorted == g.indices.toList)

  private val genTree: Gen[Any, FolderTree] =
    for {
      count   <- Gen.int(1, 14)
      choices <- Gen.listOfN(count)(Gen.int(0, 1000))
    } yield {
      val built = choices.zipWithIndex.foldLeft((List.empty[Folder], Map.empty[Option[Int], Int], Map.empty[Int, Int])) {
        case ((acc, perParent, depth), (choice, i)) =>
          val n          = i + 1
          val candidates = None :: acc.map(f => Some(f.id.toLong.toInt)).filter(p => depth(p.get) < FolderTree.MaxDepth)
          val parent     = candidates(choice % candidates.size)
          val idx        = perParent.getOrElse(parent, 0)
          (
            acc :+ folder(n, parent, idx),
            perParent.updated(parent, idx + 1),
            depth.updated(n, parent.fold(1)(depth(_) + 1))
          )
      }
      FolderTree.of(built._1)
    }

  def spec = suite("Folder domain")(
    suite("name")(
      test("trimmed, 1 to 64 characters") {
        assertTrue(
          FolderName.from("  Банки  ").map(_.value).contains("Банки"),
          FolderName.from("x" * 64).isDefined,
          FolderName.from("x" * 65).isEmpty,
          FolderName.from("   ").isEmpty,
          FolderName.from("").isEmpty
        )
      },
      test("kind names") {
        assertTrue(
          FolderKind.constraint.validate("Accounts").toOption.contains(FolderKind.Accounts),
          FolderKind.constraint.validate("Assets").toOption.contains(FolderKind.Assets),
          FolderKind.constraint.validate("Categories").toOption.isEmpty,
          FolderKind.constraint.validate("").toOption.isEmpty
        )
      }
    ),
    suite("tree rules")(
      test("depth, height and subtree") {
        assertTrue(
          sample.depthOf(fid(1)) == 1,
          sample.depthOf(fid(5)) == 4,
          sample.heightOf(fid(1)) == 4,
          sample.heightOf(fid(3)) == 1,
          sample.isInSubtree(fid(5), fid(2)),
          sample.isInSubtree(fid(2), fid(2)),
          !sample.isInSubtree(fid(3), fid(2)),
          !sample.isInSubtree(fid(1), fid(2))
        )
      },
      test("depth-first order") {
        assertTrue(sample.ordered.map(_.id.toLong) == List(1L, 2L, 4L, 5L, 3L, 6L))
      },
      test("a new folder goes last, within parent, limit and depth") {
        val full = FolderTree.of((0 until FolderTree.MaxFolders).map(i => folder(i + 1, None, i)).toList)
        assertTrue(
          sample.placeNew(None) == Right(2),
          sample.placeNew(Some(fid(1))) == Right(2),
          sample.placeNew(Some(fid(99))) == Left(ParentFolderNotFound(fid(99))),
          sample.placeNew(Some(fid(5))) == Right(0),
          full.placeNew(None) == Left(FolderLimitReached(FolderTree.MaxFolders)),
          FolderTree.of(sample.ordered :+ folder(7, Some(5), 0)).placeNew(Some(fid(7))) == Left(FolderTooDeep(FolderTree.MaxDepth))
        )
      },
      test("placeAt clamps the index and renumbers") {
        val siblings = List(folder(1, None, 0), folder(2, None, 1), folder(3, None, 2))
        assertTrue(
          FolderTree.placeAt(siblings, siblings(2), 0).map(_.id.toLong) == List(3L, 1L, 2L),
          FolderTree.placeAt(siblings, siblings(0), 99).map(_.id.toLong) == List(2L, 3L, 1L),
          FolderTree.placeAt(siblings, siblings(1), -4).map(_.id.toLong) == List(2L, 1L, 3L),
          FolderTree.placeAt(siblings, siblings(1), 1).map(_.idx) == List(0, 1, 2)
        )
      },
      test("moving renumbers the old and the new siblings") {
        val moved = sample.moved(fid(2), None, 0)
        assertTrue(
          moved.map(_.ordered.map(_.id.toLong)) == Right(List(2L, 4L, 5L, 1L, 3L, 6L)),
          moved.map(_.siblings(Some(fid(1))).map(_.idx)) == Right(List(0)),
          moved.map(_.siblings(None).map(_.idx)) == Right(List(0, 1, 2))
        )
      },
      test("a folder cannot move into its own subtree") {
        assertTrue(
          sample.moved(fid(1), Some(fid(1)), 0) == Left(FolderCycle(fid(1), fid(1))),
          sample.moved(fid(1), Some(fid(5)), 0) == Left(FolderCycle(fid(1), fid(5)))
        )
      },
      test("moving refuses unknown folders and a subtree that would pass level 5") {
        assertTrue(
          sample.moved(fid(99), None, 0) == Left(FolderNotFound(fid(99))),
          sample.moved(fid(3), Some(fid(99)), 0) == Left(ParentFolderNotFound(fid(99))),
          sample.moved(fid(1), Some(fid(6)), 0).isRight,
          FolderTree.of(sample.ordered :+ folder(7, Some(6), 0) :+ folder(8, Some(7), 0)).moved(fid(1), Some(fid(8)), 0)
            == Left(FolderTooDeep(FolderTree.MaxDepth))
        )
      },
      test("removing needs an empty folder and renumbers its siblings") {
        assertTrue(
          sample.removed(fid(1)) == Left(FolderNotEmpty(fid(1))),
          sample.removed(fid(99)) == Left(FolderNotFound(fid(99))),
          sample.removed(fid(2)).isLeft,
          sample.removed(fid(3)).map(_.siblings(Some(fid(1))).map(_.idx)) == Right(List(0)),
          sample.removed(fid(6)).map(_.siblings(None).map(_.id.toLong)) == Right(List(1L))
        )
      },
      test("changesFrom lists the folders that moved or changed position") {
        val after = sample.moved(fid(1), None, 1).toOption.get
        assertTrue(after.changesFrom(sample).map(_.id.toLong) == List(6L, 1L))
      },
      test("any move keeps numbering, count, depth and acyclicity") {
        check(genTree, Gen.int(0, 20), Gen.int(0, 20), Gen.boolean) { (tree, pick, index, toTop) =>
          val all    = tree.ordered
          val moving = all(pick % all.size)
          val parent = if (toTop) None else Some(all((pick * 7 + index) % all.size).id)
          tree.moved(moving.id, parent, index) match {
            case Left(_)      => assertTrue(true)
            case Right(after) =>
              val subtreeBefore = all.filter(f => tree.isInSubtree(f.id, moving.id)).map(_.id).toSet
              val subtreeAfter  = after.ordered.filter(f => after.isInSubtree(f.id, moving.id)).map(_.id).toSet
              assertTrue(
                after.size == tree.size,
                numbered(after),
                after.ordered.size == tree.size,
                after.ordered.forall(f => after.depthOf(f.id) <= FolderTree.MaxDepth),
                after.get(moving.id).exists(_.parentId == parent),
                subtreeBefore == subtreeAfter
              )
          }
        }
      },
      test("removing any leaf keeps the numbering") {
        check(genTree, Gen.int(0, 20)) { (tree, pick) =>
          val leaves = tree.ordered.filter(f => tree.siblings(Some(f.id)).isEmpty)
          val leaf   = leaves(pick % leaves.size)
          val after  = tree.removed(leaf.id)
          assertTrue(after.exists(t => t.size == tree.size - 1 && numbered(t)))
        }
      }
    )
  )
}
