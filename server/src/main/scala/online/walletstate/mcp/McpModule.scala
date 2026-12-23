package online.walletstate.mcp

import online.walletstate.auth.{AccessTokenResolver, TokenService}
import online.walletstate.common.context.{TokenType, UserContext, WalletContext}
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import zio.*
import zio.http.*
import zio.http.codec.PathCodec

/** The MCP endpoints as a module: infrastructure with no tables, built over the routes of the API it calls. */
final case class McpModule(resolver: AccessTokenResolver, tokens: TokenService) {

  /** `operations` become the tools of their level; `api` is the composed API every tool call runs through. */
  def routes(operations: List[ApiOperation], api: Routes[Any, Nothing], serverVersion: String): Routes[Any, Nothing] = {
    val wallet = McpProfile(
      PathCodec.empty / "api" / "mcp",
      McpProtocol.ServerName,
      McpProtocol.Instructions,
      ToolCatalog.build(operations, ApiLevel.Wallet),
      resolver.resolveWallet(_).map(grant => McpSession(grant.scope, WalletContext(grant.user, grant.wallet, TokenType.Mcp, _, _)))
    )
    val admin = McpProfile(
      PathCodec.empty / "api" / "admin" / "mcp",
      McpProtocol.AdminServerName,
      McpProtocol.AdminInstructions,
      ToolCatalog.build(operations, ApiLevel.Admin),
      resolver.resolveAdmin(_).map(grant => McpSession(grant.scope, UserContext(grant.user, TokenType.McpAdmin, _, _)))
    )
    McpRoutes(wallet, tokens, api, serverVersion).routes ++ McpRoutes(admin, tokens, api, serverVersion).routes
  }
}

object McpModule {
  val layer: ZLayer[AccessTokenResolver & TokenService, Nothing, McpModule] = ZLayer.fromFunction(McpModule.apply)
}
