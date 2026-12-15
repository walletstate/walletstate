package online.walletstate.mcp

import online.walletstate.auth.{AccessTokenResolver, TokenService}
import online.walletstate.common.http.ApiOperation
import zio.*
import zio.http.*

/** The MCP endpoint as a module: infrastructure with no tables, built over the routes of the API it calls. */
final case class McpModule(resolver: AccessTokenResolver, tokens: TokenService) {

  /** `operations` become the tools; `api` is the composed API every tool call runs through. */
  def routes(operations: List[ApiOperation], api: Routes[Any, Nothing], serverVersion: String): Routes[Any, Nothing] =
    McpRoutes(resolver, tokens, ToolCatalog.build(operations), api, serverVersion).routes
}

object McpModule {
  val layer: ZLayer[AccessTokenResolver & TokenService, Nothing, McpModule] = ZLayer.fromFunction(McpModule.apply)
}
