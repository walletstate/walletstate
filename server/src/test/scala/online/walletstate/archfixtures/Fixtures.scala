package online.walletstate.archfixtures

package good {
  package alpha.api {
    object AlphaApi { def ping: Int = 1 }
  }
  package alpha.service {
    object AlphaService { def run: Int = online.walletstate.archfixtures.good.alpha.api.AlphaApi.ping }
  }
  package beta.service {
    object BetaService { def run: Int = online.walletstate.archfixtures.good.alpha.api.AlphaApi.ping }
  }
  package common {
    object Kernel { def id: Long = 1L }
  }
  package auth {
    object Auth { def id: Long = online.walletstate.archfixtures.good.common.Kernel.id }
  }
}

package internals {
  package alpha.service {
    object AlphaInternal { def secret: Int = 42 }
  }
  package beta.service {
    object BetaService { def run: Int = online.walletstate.archfixtures.internals.alpha.service.AlphaInternal.secret }
  }
}

package layering {
  package alpha.api {
    object AlphaApi { def ping: Int = 1 }
  }
  package common {
    object Kernel { def leak: Int = online.walletstate.archfixtures.layering.alpha.api.AlphaApi.ping }
  }
  package auth {
    object Auth { def leak: Int = online.walletstate.archfixtures.layering.alpha.api.AlphaApi.ping }
  }
  package beta.domain {
    object Model { def status: zio.http.Status = zio.http.Status.Ok }
  }
}

package areas {
  package beta.first.service {
    object BetaFirstService { def run: Int = 1 }
  }
  package beta.second.service {
    object BetaSecondService { def run: Int = online.walletstate.archfixtures.areas.beta.first.service.BetaFirstService.run }
  }
  package beta.first.db {
    object FirstDb { def run: Int = online.walletstate.archfixtures.areas.beta.first.service.BetaFirstService.run }
  }
  package alpha.service {
    object AlphaService { def run: Int = online.walletstate.archfixtures.areas.beta.first.service.BetaFirstService.run }
  }
  package beta.first.domain {
    object FirstModel { def status: zio.http.Status = zio.http.Status.Ok }
  }
}

package published {
  package beta.api {
    final case class NewThing(name: String)
    trait Things { def create(data: NewThing): Int }
  }
  package beta.first.service {
    object ThingsLive extends online.walletstate.archfixtures.published.beta.api.Things {
      def create(data: online.walletstate.archfixtures.published.beta.api.NewThing): Int = data.name.length
    }
  }
  package alpha.service {
    object AlphaService {
      def run(things: online.walletstate.archfixtures.published.beta.api.Things): Int =
        things.create(online.walletstate.archfixtures.published.beta.api.NewThing("x"))
    }
  }
}

package transactions {
  package alpha.service {
    object AlphaNewWallet {
      def run(quill: online.walletstate.common.db.WalletStateQuill, wallet: online.walletstate.common.ids.WalletId) =
        quill.inNewWallet(wallet)(zio.ZIO.unit)
    }
    object AlphaTransaction {
      def run(quill: online.walletstate.common.db.WalletStateQuill) = quill.transaction(zio.ZIO.unit)
    }
  }
  package beta.first.db {
    object RegistryDb { def run: Int = 1 }
  }
  package beta.first.domain {
    final case class Wallet(name: String)
  }
  package alpha.http {
    object AlphaRegistry {
      def run: Int =
        online.walletstate.archfixtures.transactions.beta.first.db.RegistryDb.run +
          online.walletstate.archfixtures.transactions.beta.first.domain.Wallet("x").name.length
    }
  }
  package beta.first.service {
    object BetaNewWallet {
      def run(quill: online.walletstate.common.db.WalletStateQuill, wallet: online.walletstate.common.ids.WalletId) =
        quill.inNewWallet(wallet)(zio.ZIO.unit)
    }
  }
}

package mcpbad {
  package alpha.api {
    object AlphaApi { def ping: Int = 1 }
  }
  package alpha.service {
    object AlphaService { def run: Int = online.walletstate.archfixtures.mcpbad.mcp.McpEdge.edge }
  }
  package mcp {
    object McpEdge {
      def edge: Int  = 1
      def reach: Int = online.walletstate.archfixtures.mcpbad.alpha.api.AlphaApi.ping
    }
  }
}
