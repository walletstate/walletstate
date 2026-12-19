package online.walletstate.wallets.holdings.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.entries.domain.{
  EntryAccountRetired,
  EntryAssetNotEnabled,
  EntryAssetNotSupported,
  EntryNotFound,
  EntrySubjectRetired,
  EntryVersionConflict
}
import online.walletstate.wallets.holdings.domain.*
import online.walletstate.wallets.api.SubjectId
import online.walletstate.wallets.subjects.domain.{SubjectNotFound}
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint

trait HoldingsEndpoints extends WalletStateEndpoints {
  private val Tag = "Holdings"

  val getHoldingSettings =
    Endpoint(RoutePattern.GET / "api" / "subjects" / SubjectId.path("subjectId") / "holding")
      .walletStateEndpoint(Tag)
      .summary("Get the holding settings of a subject")
      .description(
        "Returns how a subject that holds a security is paid: the payout account, income category and withheld taxes."
      )
      .out[HoldingSettings]
      .errors[SubjectNotFound | HoldingSettingsNotFound]

  val setHoldingSettings =
    Endpoint(RoutePattern.PUT / "api" / "subjects" / SubjectId.path("subjectId") / "holding")
      .walletStateEndpoint(Tag)
      .summary("Set the holding settings of a subject")
      .description(
        "Creates or replaces the payout account, income category and taxes of a subject linked to a held security."
      )
      .in[HoldingSettingsBody]
      .out[HoldingSettings]
      .errors[SubjectNotFound | HoldingSubjectInvalid | HoldingReferenceInvalid]
      .validates(HoldingsValidation.settings)

  val removeHoldingSettings =
    Endpoint(RoutePattern.DELETE / "api" / "subjects" / SubjectId.path("subjectId") / "holding")
      .walletStateEndpoint(Tag)
      .summary("Remove the holding settings of a subject")
      .description(
        "Removes the holding settings of a subject; recorded payments stay."
      )
      .out[Unit](Status.NoContent)
      .errors[SubjectNotFound | HoldingSettingsNotFound]

  val getHoldingSchedule =
    Endpoint(RoutePattern.GET / "api" / "subjects" / SubjectId.path("subjectId") / "holding" / "schedule")
      .walletStateEndpoint(Tag)
      .summary("Get the payment schedule of a holding")
      .description(
        "Returns the payments a holding is due (coupons, redemption, distributions) computed from the units held, each part with its status."
      )
      .out[HoldingScheduleView]
      .errors[SubjectNotFound | HoldingSettingsNotFound]

  private val payments = RoutePattern.POST / "api" / "subjects" / SubjectId.path("subjectId") / "holding" / "payments"

  val recordHoldingPayment =
    Endpoint(payments)
      .walletStateEndpoint(Tag)
      .summary("Record a holding payment")
      .description(
        "Records a due payment part as an entry, once. Send the payment key and the amounts received."
      )
      .in[PaymentBody]
      .out[PaymentPart](Status.Created)
      .errors[
        SubjectNotFound | HoldingSettingsNotFound | HoldingPaymentNotFound | HoldingPaymentNotDue | HoldingPartClosed | HoldingNotHeld |
          HoldingPayoutMissing | HoldingPaymentAmountsInvalid | HoldingReinvestInvalid | EntryAccountRetired | EntryAssetNotEnabled |
          EntryAssetNotSupported | EntrySubjectRetired
      ]
      .validates(HoldingsValidation.payment)

  val linkHoldingPayment =
    Endpoint(payments / "link")
      .walletStateEndpoint(Tag)
      .summary("Link an existing entry to a payment")
      .description(
        "Marks a payment part as paid by an entry already in the ledger. Send the entry's current version; candidates come from getHoldingLinkCandidates."
      )
      .in[LinkBody]
      .out[PaymentPart]
      .errors[
        SubjectNotFound | HoldingSettingsNotFound | HoldingPaymentNotFound | HoldingPaymentNotDue | HoldingPartClosed | HoldingNotHeld |
          HoldingPayoutMissing | HoldingPaymentAmountsInvalid | EntryNotFound | EntryVersionConflict | HoldingEntryLinked |
          HoldingLinkEntryInvalid | EntryAccountRetired | EntryAssetNotEnabled | EntryAssetNotSupported | EntrySubjectRetired
      ]
      .validates(HoldingsValidation.link)

  val skipHoldingPayment =
    Endpoint(payments / "skip")
      .walletStateEndpoint(Tag)
      .summary("Skip a payment part")
      .description(
        "Marks a due payment part as not received, without recording an entry."
      )
      .in[PartKeyBody]
      .out[PaymentPart]
      .errors[SubjectNotFound | HoldingSettingsNotFound | HoldingPaymentNotFound | HoldingPaymentNotDue | HoldingPartClosed | HoldingNotHeld]
      .validates(HoldingsValidation.partKey)

  val reopenHoldingPayment =
    Endpoint(payments / "reopen")
      .walletStateEndpoint(Tag)
      .summary("Reopen a payment part")
      .description(
        "Reopens a skipped or recorded payment part, removing the entry link or the recorded entry."
      )
      .in[PartKeyBody]
      .out[PaymentPart]
      .errors[
        SubjectNotFound | HoldingSettingsNotFound | HoldingPartNotReopenable | EntryAccountRetired | EntryAssetNotEnabled | EntryAssetNotSupported |
          EntrySubjectRetired
      ]
      .validates(HoldingsValidation.partKey)

  val getHoldingLinkCandidates =
    Endpoint(RoutePattern.GET / "api" / "subjects" / SubjectId.path("subjectId") / "holding" / "payments" / "candidates")
      .walletStateEndpoint(Tag)
      .summary("List entries that could pay a part")
      .description(
        "Returns entries that match a payment part by date and amount, to be linked with linkHoldingPayment."
      )
      .query(HttpCodec.query[CandidatesQuery])
      .out[List[LinkCandidate]]
      .errors[SubjectNotFound | HoldingSettingsNotFound | HoldingPaymentNotFound | HoldingPayoutMissing]
      .validates(HoldingsValidation.candidates)

  val listHoldings =
    Endpoint(RoutePattern.GET / "api" / "holdings")
      .walletStateEndpoint(Tag)
      .summary("List holdings")
      .description(
        "Returns every subject that holds a security with the units held, the value and the next payment."
      )
      .out[List[HoldingOverview]]

  val endpoints: List[ApiOperation] = List(
    getHoldingSettings.operation("getHoldingSettings", ApiLevel.Wallet),
    setHoldingSettings.operation("setHoldingSettings", ApiLevel.Wallet),
    removeHoldingSettings.operation("removeHoldingSettings", ApiLevel.Wallet),
    getHoldingSchedule.operation("getHoldingSchedule", ApiLevel.Wallet),
    recordHoldingPayment.operation("recordHoldingPayment", ApiLevel.Wallet),
    linkHoldingPayment.operation("linkHoldingPayment", ApiLevel.Wallet),
    skipHoldingPayment.operation("skipHoldingPayment", ApiLevel.Wallet),
    reopenHoldingPayment.operation("reopenHoldingPayment", ApiLevel.Wallet),
    getHoldingLinkCandidates.operation("getHoldingLinkCandidates", ApiLevel.Wallet),
    listHoldings.operation("listHoldings", ApiLevel.Wallet)
  )
}

object HoldingsEndpoints extends HoldingsEndpoints
