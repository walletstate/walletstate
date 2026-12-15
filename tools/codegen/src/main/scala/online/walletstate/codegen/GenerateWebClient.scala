package online.walletstate.codegen

import online.walletstate.ApiContract
import zio.http.webclient.WebClientGen

// `sbt codegen/run`: writes the web client for the server's endpoints (part of `sbt updateContract`).
object GenerateWebClient {
  def production: Map[String, String] =
    WebClientGen.generate(ApiContract.endpoints)

  def main(args: Array[String]): Unit =
    println(WebClientFiles.write(WebClientFiles.productionDir, production))
}
