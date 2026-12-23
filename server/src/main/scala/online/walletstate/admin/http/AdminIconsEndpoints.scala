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
      .summary("List the global icons")
      .description(
        "Returns the icons every wallet can use, in upload order, with id, image type, purposes and keywords; image data is not included."
      )
      .out[List[IconView]]

  val uploadGlobalIcon =
    Endpoint(RoutePattern.POST / "api" / "admin" / "icons")
      .walletStateEndpoint(Tag)
      .summary("Upload a global icon")
      .description(
        "Adds an image every wallet can use: content is base64 of at most 100 KiB matching contentType (image/png, image/jpeg, image/webp, image/avif or image/svg+xml), purposes are any of Accounts, Categories, Assets and Subjects, keywords are search words. The same picture uploaded again returns the existing icon unchanged. An icon cannot be deleted."
      )
      .in[IconUploadBody]
      .outCodec(IconsCodecs.upload)
      .errors[IconLimitReached]
      .validates(IconBodyValidation.upload)

  val editGlobalIcon =
    Endpoint(RoutePattern.PUT / "api" / "admin" / "icons" / IconId.path("iconId"))
      .walletStateEndpoint(Tag)
      .summary("Edit a global icon")
      .description(
        "Replaces the purposes and keywords of a global icon for every wallet; the picture itself cannot change. The id comes from listGlobalIcons."
      )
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
