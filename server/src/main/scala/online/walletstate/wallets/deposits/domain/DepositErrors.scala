package online.walletstate.wallets.deposits.domain

import online.walletstate.common.errors.*
import online.walletstate.wallets.api.EntryId
import online.walletstate.wallets.subjects.domain.SubjectId

import java.time.LocalDate

sealed trait DepositError extends AppError

final case class DepositTermsNotFound(subject: SubjectId) extends DepositError, NotFound {
  def message: String = s"Subject ${subject.toLong} has no deposit terms"
}

final case class DepositAccountInvalid(subject: SubjectId) extends DepositError, Conflict {
  def message: String = s"The link of subject ${subject.toLong} is not an available deposit account"
}

/** `field` names the body field: `asset`, `payoutAccount`, `incomeAccount` or `taxes[i].account`. */
final case class DepositReferenceInvalid(field: String) extends DepositError, Conflict {
  def message: String = s"The value of $field was not found, is not available or has the wrong type"
}

final case class DepositPeriodNotFound(subject: SubjectId, to: LocalDate) extends DepositError, NotFound {
  def message: String = s"Deposit of subject ${subject.toLong} has no period ending on $to"
}

final case class DepositAccrualNotDue(to: LocalDate) extends DepositError, Conflict {
  def message: String = s"The period ending on $to is not due yet"
}

final case class DepositAccrualRecorded(to: LocalDate, entry: EntryId) extends DepositError, Conflict {
  def message: String = s"The period ending on $to is already recorded by entry ${entry.toLong}"
}

final case class DepositRateMissing(to: LocalDate) extends DepositError, Conflict {
  def message: String = s"No rate covers the period ending on $to, so its amounts cannot be computed"
}

/** `field` is `taxes`, `taxes[i]` or `gross`. */
final case class DepositAccrualAmountsInvalid(field: String) extends DepositError, Conflict {
  def message: String = s"The amounts of the accrual are not valid: $field"
}

/** The recorded accruals whose period end the new terms do not have. */
final case class DepositRecordedPeriodsMoved(dates: List[LocalDate]) extends DepositError, Conflict {
  def message: String = s"The new terms have no period ending on ${dates.mkString(", ")}, which are recorded"
}
