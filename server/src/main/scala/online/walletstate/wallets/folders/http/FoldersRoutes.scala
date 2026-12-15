package online.walletstate.wallets.folders.http

import online.walletstate.common.context.WalletContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.wallets.folders.domain.FolderView
import online.walletstate.wallets.folders.service.FoldersService
import zio.http.*

final case class FoldersRoutes(folders: FoldersService) extends WalletStateRoutes, FoldersEndpoints {

  override val walletRoutes: Routes[WalletContext, Response] = Routes(
    listFolders.implement { query =>
      for {
        kind  <- FoldersValidation.list.validate(query)
        found <- folders.list(kind)
      } yield found.map(FolderView.of)
    },
    createFolder.implement { body =>
      for {
        data   <- FoldersValidation.create.validate(body)
        folder <- folders.create(data)
      } yield FolderView.of(folder)
    },
    renameFolder.implement { (id, body) =>
      for {
        name   <- FoldersValidation.rename.validate(body)
        folder <- folders.rename(id, name)
      } yield FolderView.of(folder)
    },
    moveFolder.implement { (id, body) =>
      for {
        to     <- FoldersValidation.move.validate(body)
        folder <- folders.move(id, to)
      } yield FolderView.of(folder)
    },
    deleteFolder.implement(id => folders.delete(id))
  )
}
