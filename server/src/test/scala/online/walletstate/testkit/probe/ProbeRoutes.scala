package online.walletstate.testkit.probe

import online.walletstate.common.WalletStateModule
import online.walletstate.common.context.UserContext
import online.walletstate.common.http.{ApiOperation, WalletStateRoutes}
import online.walletstate.common.ids.IdGenerator
import zio.*
import zio.http.*
import zio.http.endpoint.Endpoint

final case class ProbeRoutes(gen: IdGenerator) extends WalletStateRoutes {

  override val endpoints: List[ApiOperation] = ProbeEndpoints.endpoints

  private val boom = Endpoint(RoutePattern.GET / "probe" / "boom").out[String]
  private val echo = Endpoint(RoutePattern.POST / "probe" / "echo").in[CreateProbe].out[String]

  override val publicRoutes: Routes[Any, Response] =
    ProbeEndpoints.routes.provideEnvironment(ZEnvironment(gen)) ++
      Routes(boom.implement(_ => ZIO.die(new IllegalStateException("secret internals"))))

  override val userRoutes: Routes[UserContext, Response] =
    Routes(echo.implement(in => ZIO.logInfo("echo handled").as(in.name.length.toString)))
}

/** The probe routes as a module, for server tests. */
final case class ProbeModule(gen: IdGenerator) extends WalletStateModule {
  val migrations: Option[String]      = None
  val routes: List[WalletStateRoutes] = List(ProbeRoutes(gen))
}
