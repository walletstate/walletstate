package online.walletstate.wallets.folders.domain

/** A value with a position among the siblings of its folder, so the rules work on an aggregate and on a stored row alike. */
trait Positioned[A] {
  type Id
  def id(a: A): Id
  def withIdx(a: A, idx: Int): A
}

/** Pure rules for the order of items that live in a folder (or at a tree's top level): they are numbered `0..n-1`. */
object Positions {

  /** The items in order, numbered from 0. */
  def renumber[A](items: List[A])(using p: Positioned[A]): List[A] = items.zipWithIndex.map((a, i) => p.withIdx(a, i))

  /** `siblings` with `item` (taken out first, if it is there) inserted at `index`, clamped to the ends, and renumbered. */
  def placeAt[A](siblings: List[A], item: A, index: Int)(using p: Positioned[A]): List[A] = {
    val others = siblings.filterNot(p.id(_) == p.id(item))
    val at     = math.max(0, math.min(index, others.size))
    renumber(others.take(at) ++ List(item) ++ others.drop(at))
  }
}
