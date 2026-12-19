package online.walletstate.wallets.folders.domain

import online.walletstate.wallets.api.FolderId

/** The folders of one wallet and kind with the tree rules; every change returns a new tree, siblings numbered `0..n-1`. */
final class FolderTree private (private val byId: Map[FolderId, Folder]) {
  import FolderTree.*

  private val children: Map[Option[FolderId], List[Folder]] =
    byId.values.toList.groupBy(_.parentId).map((parent, folders) => parent -> folders.sortBy(f => (f.idx, f.id)))

  def size: Int = byId.size

  def get(id: FolderId): Option[Folder] = byId.get(id)

  def siblings(parent: Option[FolderId]): List[Folder] = children.getOrElse(parent, Nil)

  /** Each folder followed by its subfolders, siblings by `idx`. */
  def ordered: List[Folder] = {
    def below(parent: Option[FolderId]): List[Folder] = siblings(parent).flatMap(f => f :: below(Some(f.id)))
    below(None)
  }

  /** The level of a folder: a top-level folder is 1. */
  def depthOf(id: FolderId): Int = ancestry(id).size

  /** The levels of the subtree: a folder without subfolders is 1. */
  def heightOf(id: FolderId): Int = 1 + siblings(Some(id)).map(f => heightOf(f.id)).maxOption.getOrElse(0)

  /** True for `root` itself and for any folder below it. */
  def isInSubtree(candidate: FolderId, root: FolderId): Boolean = ancestry(candidate).contains(root)

  /** The `idx` for a folder created last under `parent`. */
  def placeNew(parent: Option[FolderId]): Either[ParentFolderNotFound | FolderLimitReached | FolderTooDeep, Int] =
    for {
      _ <- parentExists(parent)
      _ <- Either.cond(size < MaxFolders, (), FolderLimitReached(MaxFolders))
      _ <- Either.cond(parent.fold(0)(depthOf) < MaxDepth, (), FolderTooDeep(MaxDepth))
    } yield siblings(parent).size

  /** The folder with its subtree under `parent` at `index` (past the end means last). */
  def moved(
      id: FolderId,
      parent: Option[FolderId],
      index: Int
  ): Either[FolderNotFound | ParentFolderNotFound | FolderCycle | FolderTooDeep, FolderTree] =
    for {
      folder <- byId.get(id).toRight(FolderNotFound(id))
      _      <- parentExists(parent)
      _      <- parent.fold(Right(()))(p => Either.cond(!isInSubtree(p, id), (), FolderCycle(id, p)))
      _      <- Either.cond(parent.fold(0)(depthOf) + heightOf(id) <= MaxDepth, (), FolderTooDeep(MaxDepth))
    } yield {
      val left   = if (folder.parentId == parent) Nil else renumber(siblings(folder.parentId).filterNot(_.id == id))
      val target = placeAt(siblings(parent), folder.copy(parentId = parent), index)
      new FolderTree(byId ++ (left ++ target).map(f => f.id -> f))
    }

  /** The tree without a folder that has no subfolders. */
  def removed(id: FolderId): Either[FolderNotFound | FolderNotEmpty, FolderTree] =
    for {
      folder <- byId.get(id).toRight(FolderNotFound(id))
      _      <- Either.cond(siblings(Some(id)).isEmpty, (), FolderNotEmpty(id))
    } yield new FolderTree((byId - id) ++ renumber(siblings(folder.parentId).filterNot(_.id == id)).map(f => f.id -> f))

  /** The folders whose parent or position differ from `before`. */
  def changesFrom(before: FolderTree): List[Folder] =
    ordered.filter(f => before.get(f.id).exists(b => b.parentId != f.parentId || b.idx != f.idx))

  private def parentExists(parent: Option[FolderId]): Either[ParentFolderNotFound, Unit] =
    parent.fold(Right(()))(p => Either.cond(byId.contains(p), (), ParentFolderNotFound(p)))

  // The folder itself first, then its ancestors up to the top level.
  private def ancestry(id: FolderId): List[FolderId] = {
    @scala.annotation.tailrec
    def loop(current: Option[FolderId], acc: List[FolderId]): List[FolderId] =
      current.flatMap(byId.get) match {
        case Some(f) if acc.size <= byId.size => loop(f.parentId, f.id :: acc)
        case _                                => acc.reverse
      }
    loop(Some(id), Nil)
  }
}

object FolderTree {
  val MaxDepth: Int   = 5
  val MaxFolders: Int = 500

  def of(folders: List[Folder]): FolderTree = new FolderTree(folders.map(f => f.id -> f).toMap)

  def renumber(folders: List[Folder]): List[Folder] = folders.zipWithIndex.map((f, i) => f.copy(idx = i))

  /** `siblings` with `folder` (taken out first, if it is there) inserted at `index`, clamped to the ends, and renumbered. */
  def placeAt(siblings: List[Folder], folder: Folder, index: Int): List[Folder] = {
    val others = siblings.filterNot(_.id == folder.id)
    val at     = math.max(0, math.min(index, others.size))
    renumber(others.take(at) ++ List(folder) ++ others.drop(at))
  }
}
