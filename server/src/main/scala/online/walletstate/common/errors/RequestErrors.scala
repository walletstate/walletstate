package online.walletstate.common.errors

/** The request could not be decoded; `reason` names zio-http's decoding failure (`MalformedBody`, `MissingHeader`, …). */
final case class InvalidRequest(reason: String) extends Invalid {
  def message: String = s"The request could not be decoded ($reason)"
}

final case class RouteNotFound(method: String, path: String) extends NotFound {
  def message: String = s"No route for $method $path"
}
