package online.walletstate.wallets.analytics.domain

import online.walletstate.common.values.EnumCompanion
import online.walletstate.wallets.api.{AccountId, AssetId}
import online.walletstate.wallets.entries.domain.{EntryDayTotal, GroupDayTotal, GroupTotal, Total}
import zio.schema.{DeriveSchema, Schema}

/** What a sum of placed money is of: one holding, several holdings bought or sold together, or a deposit account. */
enum PlacementKind {
  case Asset, SeveralAssets, Deposit
}

object PlacementKind extends EnumCompanion[PlacementKind] {
  given Schema[PlacementKind] = DeriveSchema.gen[PlacementKind]
}

final case class Placement(kind: PlacementKind, placed: Option[AssetId], deposit: Option[AccountId])

object Placement {
  def holding(asset: AssetId): Placement     = Placement(PlacementKind.Asset, Some(asset), None)
  val several: Placement                     = Placement(PlacementKind.SeveralAssets, None, None)
  def deposit(account: AccountId): Placement = Placement(PlacementKind.Deposit, None, Some(account))
}

/** A sum in `asset`, positive when it was paid or put on, negative when received or taken. */
final case class PlacedSum(placement: Placement, asset: AssetId, amount: BigDecimal)

object Placements {

  private def add(a: BigDecimal, b: BigDecimal): BigDecimal = BigDecimal(a.bigDecimal.add(b.bigDecimal))

  /** What one entry put into assets, from the sums of its `Conversion` postings per asset; `money` are the assets that are not holdings. */
  def trade(conversion: List[(AssetId, BigDecimal)], money: Set[AssetId]): List[PlacedSum] = {
    val (paid, holdings)         = conversion.filter(_._2.signum != 0).partition((asset, _) => money.contains(asset))
    def of(placement: Placement) = paid.map((asset, amount) => PlacedSum(placement, asset, amount))
    holdings match {
      case Nil                                                      => Nil
      case List((holding, _))                                       => of(Placement.holding(holding))
      case List(a, b) if paid.isEmpty && a._2.signum != b._2.signum =>
        val ((out, amount), (in, _)) = if (a._2.signum > 0) (a, b) else (b, a)
        List(PlacedSum(Placement.holding(in), out, amount), PlacedSum(Placement.holding(out), out, -amount))
      case _ => of(Placement.several)
    }
  }

  /** The day sums of the trades among the `Conversion` sums, each entry attributed on its own. */
  def trades(sums: List[EntryDayTotal], money: Set[AssetId]): List[GroupDayTotal[Placement]] =
    sums.groupBy(s => (s.entry, s.day)).toList.flatMap { case ((_, day), entry) =>
      trade(entry.map(s => s.asset -> s.amount.value), money).map(p => GroupDayTotal(p.placement, p.asset, day, Total.unchecked(p.amount)))
    }

  /** The day sums of the deposit accounts in money; a holding on a deposit counts only as a trade. */
  def deposits(sums: List[GroupDayTotal[AccountId]], money: Set[AssetId]): List[GroupDayTotal[Placement]] =
    sums.filter(s => money.contains(s.asset)).map(s => GroupDayTotal(Placement.deposit(s.group), s.asset, s.day, s.amount))

  /** The day sums added up per placement and asset. */
  def totals(sums: List[GroupDayTotal[Placement]]): List[GroupTotal[Placement]] =
    sums.groupMapReduce(s => (s.group, s.asset))(_.amount.value)(add).toList.map { case ((placement, asset), amount) =>
      GroupTotal(placement, asset, Total.unchecked(amount))
    }
}

/** The sum of a placement in an asset in the period and in the compared one (none when nothing is compared). */
final case class PlacementRow(
    kind: PlacementKind,
    placed: Option[AssetId],
    deposit: Option[AccountId],
    asset: AssetId,
    amount: Total,
    comparedAmount: Option[Total]
)

object PlacementRow {
  given Schema[PlacementRow] = DeriveSchema.gen[PlacementRow]

  private def order(p: Placement): (Int, Long) = (p.kind.ordinal, p.placed.map(_.toLong).orElse(p.deposit.map(_.toLong)).getOrElse(0L))

  def merge(current: List[GroupTotal[Placement]], compared: Option[List[GroupTotal[Placement]]]): List[PlacementRow] =
    GroupSum.merge(current, compared)(order).map(s =>
      PlacementRow(s.group.kind, s.group.placed, s.group.deposit, s.asset, s.amount, s.comparedAmount)
    )
}

/** The answer: the dates of both periods and what was put into assets and on deposits. */
final case class PlacementTotals(period: DaySpan, compared: Option[DaySpan], rows: List[PlacementRow])

object PlacementTotals {
  given Schema[PlacementTotals] = DeriveSchema.gen[PlacementTotals]
}
