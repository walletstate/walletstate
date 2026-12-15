package online.walletstate.icons.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.icons.api.*
import zio.http.*
import zio.http.endpoint.Endpoint

trait IconsEndpoints extends WalletStateEndpoints {
  private val Tag = "Icons"

  val uploadIcon =
    Endpoint(RoutePattern.POST / "api" / "icons")
      .walletStateEndpoint(Tag)
      .summary("Upload an icon")
      .description(
        "Uploads an image (base64 in the JSON body, at most about 100 KiB) as an icon of the wallet and returns its id. Use the id as iconId of accounts, assets and subjects."
      )
      .in[IconUploadBody]
      .outCodec(IconsCodecs.upload)
      .errors[IconLimitReached]
      .validates(IconBodyValidation.upload)

  val editIcon =
    Endpoint(RoutePattern.PUT / "api" / "icons" / IconId.path("iconId"))
      .walletStateEndpoint(Tag)
      .summary("Edit an icon")
      .description(
        "Changes the name or tags of an icon of the wallet."
      )
      .in[IconEditBody]
      .out[IconView]
      .errors[IconNotFound]
      .validates(IconBodyValidation.edit)

  val listIcons =
    Endpoint(RoutePattern.GET / "api" / "icons")
      .walletStateEndpoint(Tag)
      .summary("List the icons")
      .description(
        "Returns the global icons and the wallet's own icons with their ids. Icon image data is not included."
      )
      .out[List[IconView]]

  val getIconContent =
    Endpoint(RoutePattern.GET / "api" / "icons" / IconId.path("iconId"))
      .walletStateEndpoint(Tag)
      .summary("Download an icon image")
      .description(
        "Returns the image of an icon as bytes (not JSON). It is not available as an assistant tool."
      )
      .outCodec(IconsCodecs.file)
      .errors[IconNotFound]

  val endpoints: List[ApiOperation] = List(
    uploadIcon.operation("uploadIcon", ApiLevel.Wallet),
    editIcon.operation("editIcon", ApiLevel.Wallet),
    listIcons.operation("listIcons", ApiLevel.Wallet),
    getIconContent.operation("getIconContent", ApiLevel.Wallet)
  )
}

object IconsEndpoints extends IconsEndpoints
