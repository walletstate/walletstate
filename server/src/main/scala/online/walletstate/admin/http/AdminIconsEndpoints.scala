package online.walletstate.admin.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.icons.api.*
import zio.http.*
import zio.http.endpoint.Endpoint

trait AdminIconsEndpoints extends WalletStateEndpoints {
  private val Tag = "Admin"

  val listGlobalIcons =
    Endpoint(RoutePattern.GET / "api" / "admin" / "icons")
      .walletStateEndpoint(Tag)
      .out[List[IconView]]

  val uploadGlobalIcon =
    Endpoint(RoutePattern.POST / "api" / "admin" / "icons")
      .walletStateEndpoint(Tag)
      .in[IconUploadBody]
      .outCodec(IconsCodecs.upload)
      .errors[IconLimitReached]
      .validates(IconBodyValidation.upload)

  val editGlobalIcon =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "icons" / IconId.path("iconId"))
      .walletStateEndpoint(Tag)
      .in[IconEditBody]
      .out[IconView]
      .errors[IconNotFound]
      .validates(IconBodyValidation.edit)

  val getGlobalIconContent =
    Endpoint(RoutePattern.GET / "api" / "admin" / "icons" / IconId.path("iconId"))
      .walletStateEndpoint(Tag)
      .outCodec(IconsCodecs.file)
      .errors[IconNotFound]

  val endpoints: List[ApiOperation] = List(
    listGlobalIcons.operation("listGlobalIcons", ApiLevel.Admin),
    uploadGlobalIcon.operation("uploadGlobalIcon", ApiLevel.Admin),
    editGlobalIcon.operation("editGlobalIcon", ApiLevel.Admin),
    getGlobalIconContent.operation("getGlobalIconContent", ApiLevel.Admin)
  )
}

object AdminIconsEndpoints extends AdminIconsEndpoints
