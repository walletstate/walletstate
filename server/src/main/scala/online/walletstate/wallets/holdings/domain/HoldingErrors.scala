package online.walletstate.wallets.holdings.domain

import online.walletstate.common.errors.*

import online.walletstate.wallets.api.{AccountId, EntryId}
import online.walletstate.wallets.subjects.domain.SubjectId

import java.time.LocalDate
sealed trait HoldingError extends AppError

final case class HoldingSettingsNotFound(subject: SubjectId) extends HoldingError, NotFound {
  def message: String = s"Subject ${subject.toLong} has no holding settings"
}

final case class HoldingSubjectInvalid(subject: SubjectId) extends HoldingError, Conflict {
  def message: String = s"The link of subject ${subject.toLong} is not an available security with payments"
}

/** `field` names the body field: `payouts[i].account`, `payouts[i].payoutAccount`, `incomeAccount` or `taxes[i].account`. */
final case class HoldingReferenceInvalid(field: String) extends HoldingError, Conflict {
  def message: String = s"The value of $field was not found, is not available or has the wrong type"
}

final case class HoldingPaymentNotFound(subject: SubjectId, date: LocalDate, `type`: PaymentType) extends HoldingError, NotFound {
  def message: String = s"Holding of subject ${subject.toLong} has no ${`type`} on $date"
}

final case class HoldingPaymentNotDue(date: LocalDate) extends HoldingError, Conflict {
  def message: String = s"The payment on $date is not due yet"
}

final case class HoldingPartClosed(date: LocalDate, `type`: PaymentType, account: AccountId, status: PartStatus) extends HoldingError, Conflict {
  def message: String = s"The part of account ${account.toLong} of the ${`type`} on $date is already closed: $status"
}

final case class HoldingNotHeld(date: LocalDate, account: AccountId) extends HoldingError, Conflict {
  def message: String = s"Account ${account.toLong} held no units the day before $date"
}

final case class HoldingPayoutMissing(account: AccountId) extends HoldingError, Conflict {
  def message: String = s"Account ${account.toLong} has no account to receive its payments"
}

final case class HoldingEntryLinked(entry: EntryId) extends HoldingError, Conflict {
  def message: String = s"Entry ${entry.toLong} already closes another payment part"
}

final case class HoldingLinkEntryInvalid(entry: EntryId) extends HoldingError, Conflict {
  def message: String = s"Entry ${entry.toLong} cannot close this payment part"
}

final case class HoldingPartNotReopenable(status: PartStatus) extends HoldingError, Conflict {
  def message: String = s"A part that is $status cannot be reopened here"
}

/** `field` is `taxes`, `taxes[i]` or `gross`. */
final case class HoldingPaymentAmountsInvalid(field: String) extends HoldingError, Conflict {
  def message: String = s"The amounts of the payment are not valid: $field"
}

/** `field` is `reinvest`, `reinvest.units`, `reinvest.cost` or `reinvest.account`. */
final case class HoldingReinvestInvalid(field: String) extends HoldingError, Conflict {
  def message: String = s"The reinvestment is not valid: $field"
}
