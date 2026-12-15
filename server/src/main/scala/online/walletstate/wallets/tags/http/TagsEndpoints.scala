package online.walletstate.wallets.tags.http

import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.{ApiLevel, ApiOperation}
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.wallets.tags.domain.*
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint

trait TagsEndpoints extends WalletStateEndpoints {
  private val Tag = "Tags"

  val listTags =
    Endpoint(RoutePattern.GET / "api" / "tags")
      .walletStateEndpoint(Tag)
      .summary("List the tag keys and values in use")
      .description(
        "Returns the tag keys the wallet uses on accounts, subjects, entries or postings, each with its values and counts. Use the keys and values in the tag filter of listEntries."
      )
      .query(HttpCodec.query[TagsQuery])
      .out[List[TagSummary]]
      .validates(TagsValidation.list)

  val endpoints: List[ApiOperation] = List(listTags.operation("listTags", ApiLevel.Wallet))
}

object TagsEndpoints extends TagsEndpoints
