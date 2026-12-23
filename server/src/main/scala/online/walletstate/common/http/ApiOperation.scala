package online.walletstate.common.http

import zio.http.Method
import zio.http.endpoint.Endpoint

/** Who may call an operation: the auth middleware group of the routes that serve it. */
enum ApiLevel {
  case Public, User, Admin, Wallet
}

/** A named endpoint with the level of its routes, whether it only reads and whether it may be an MCP tool. */
final case class ApiOperation(name: String, endpoint: Endpoint[?, ?, ?, ?, ?], level: ApiLevel, readOnly: Boolean, tool: Boolean)

object ApiOperation {
  extension (endpoint: Endpoint[?, ?, ?, ?, ?]) {

    /** `readOnly` is true for a `GET` unless stated; a `POST` that computes without writing passes `readOnly = true`. */
    def operation(name: String, level: ApiLevel, readOnly: Boolean = false, tool: Boolean = true): ApiOperation =
      ApiOperation(name, endpoint, level, readOnly || endpoint.route.method == Method.GET, tool)
  }
}
