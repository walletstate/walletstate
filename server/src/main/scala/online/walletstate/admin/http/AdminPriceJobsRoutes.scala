package online.walletstate.admin.http

import online.walletstate.common.context.UserContext
import online.walletstate.common.http.WalletStateRoutes
import online.walletstate.marketdata.api.*
import zio.*
import zio.http.*

final case class AdminPriceJobsRoutes(priceJobs: PriceJobs) extends WalletStateRoutes, AdminPriceJobsEndpoints {

  override val adminRoutes: Routes[UserContext, Response] = Routes(
    listPriceJobs.implement(_ => priceJobs.today.zipWith(priceJobs.jobs)(PriceJobList(_, _))),
    listPriceRuns.implement { (raw, query) =>
      for {
        job  <- PriceJobKey.parse(raw)
        page <- AdminPriceJobsValidation.runs.validate(query)
        runs <- priceJobs.runs(job, page)
      } yield runs
    },
    getPriceRun.implement(id => priceJobs.run(id)),
    startPriceRun.implement { (raw, body) =>
      for {
        job   <- PriceJobKey.parse(raw)
        today <- priceJobs.today
        range <- AdminPriceJobsValidation.run(job, today).validate(body)
        user  <- ZIO.service[UserContext]
        run   <- priceJobs.start(job, range, user.user)
      } yield run
    },
    listPriceJobAssets.implement { raw =>
      PriceJobKey.parse(raw).flatMap(priceJobs.mapping)
    },
    addPriceJobAsset.implement { (raw, body) =>
      for {
        job  <- PriceJobKey.parse(raw)
        data <- AdminPriceJobsValidation.mapping(job).validate(body)
        view <- priceJobs.addAsset(job, data)
      } yield view
    },
    changePriceJobAsset.implement { (raw, asset, body) =>
      for {
        job  <- PriceJobKey.parse(raw)
        key  <- AdminPriceJobsValidation.keyOnly(job).validate(body)
        view <- priceJobs.changeKey(job, asset, key)
      } yield view
    },
    removePriceJobAsset.implement { (raw, asset) =>
      PriceJobKey.parse(raw).flatMap(priceJobs.removeAsset(_, asset))
    }
  )
}
