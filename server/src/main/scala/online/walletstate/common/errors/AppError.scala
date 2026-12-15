package online.walletstate.common.errors

trait AppError {
  def message: String
}

trait Unauthorized extends AppError

trait NotFound extends AppError

trait Forbidden extends AppError

trait Conflict extends AppError

trait Invalid extends AppError
