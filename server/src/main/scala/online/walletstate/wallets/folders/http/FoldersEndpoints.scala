package online.walletstate.wallets.folders.http

import online.walletstate.wallets.api.FolderId
import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.folders.domain.*
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint

trait FoldersEndpoints extends WalletStateEndpoints {
  private val Tag = "Folders"

  val listFolders =
    Endpoint(RoutePattern.GET / "api" / "folders")
      .walletStateEndpoint(Tag)
      .summary("List folders")
      .description(
        "Returns the folders of the wallet as a flat list in depth-first order. Filter by kind: Accounts holds asset, liability and equity accounts, Income and Expense hold the categories, Assets holds wallet assets and Subjects holds subjects."
      )
      .query(HttpCodec.query[FolderQuery])
      .out[List[FolderView]]
      .validates(FoldersValidation.list)

  val createFolder =
    Endpoint(RoutePattern.POST / "api" / "folders")
      .walletStateEndpoint(Tag)
      .summary("Create a folder")
      .description(
        "Creates a folder of a kind under a parent folder, or at the top level when the parent is omitted. Names are unique among siblings and the tree has a depth limit."
      )
      .in[CreateFolderBody]
      .out[FolderView](Status.Created)
      .errors[ParentFolderNotFound | FolderNameTaken | FolderTooDeep | FolderLimitReached]
      .validates(FoldersValidation.create)

  val renameFolder =
    Endpoint(RoutePattern.PUT / "api" / "folders" / FolderId.path("folderId"))
      .walletStateEndpoint(Tag)
      .summary("Rename a folder")
      .description(
        "Changes the name of a folder; the name must be unique among its siblings."
      )
      .in[RenameFolderBody]
      .out[FolderView]
      .errors[FolderNotFound | FolderNameTaken]
      .validates(FoldersValidation.rename)

  val moveFolder =
    Endpoint(RoutePattern.POST / "api" / "folders" / FolderId.path("folderId") / "move")
      .walletStateEndpoint(Tag)
      .summary("Move a folder")
      .description(
        "Moves a folder with its content under another parent of the same kind, or to the top level, at a given position. A folder cannot be moved into itself or its descendants."
      )
      .in[MoveFolderBody]
      .out[FolderView]
      .errors[FolderNotFound | ParentFolderNotFound | FolderCycle | FolderNameTaken | FolderTooDeep]
      .validates(FoldersValidation.move)

  val deleteFolder =
    Endpoint(RoutePattern.DELETE / "api" / "folders" / FolderId.path("folderId"))
      .walletStateEndpoint(Tag)
      .summary("Delete an empty folder")
      .description(
        "Deletes a folder that has no subfolders and no items."
      )
      .out[Unit](Status.NoContent)
      .errors[FolderNotFound | FolderNotEmpty]

  val endpoints: List[ApiOperation] = List(
    listFolders.operation("listFolders", ApiLevel.Wallet),
    createFolder.operation("createFolder", ApiLevel.Wallet),
    renameFolder.operation("renameFolder", ApiLevel.Wallet),
    moveFolder.operation("moveFolder", ApiLevel.Wallet),
    deleteFolder.operation("deleteFolder", ApiLevel.Wallet)
  )
}

object FoldersEndpoints extends FoldersEndpoints
