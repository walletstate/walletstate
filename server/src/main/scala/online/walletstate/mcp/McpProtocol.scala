package online.walletstate.mcp

import zio.json.ast.Json

/** The protocol itself, with no tools and no transport: versions, the handshake and what a method asks for. */
object McpProtocol {

  /** Newest last. */
  val Versions: List[String] = List("2025-06-18", "2025-11-25")

  val Latest: String = Versions.last

  val ServerName = "walletstate"

  val AdminServerName = "walletstate-admin"

  /** The requested version when supported, the latest otherwise. */
  def negotiate(requested: Option[String]): String = requested.filter(Versions.contains).getOrElse(Latest)

  val Instructions: String =
    """WalletState is a personal-finance ledger of one wallet. Money is recorded as double-entry entries: an entry has postings, each posting moves a signed amount of an asset on an account, and the postings of an entry balance to zero per asset.
      |Categories are accounts of kind Income or Expense; a spending is an entry from a money account to an Expense account. Entries that are not sorted yet wait in the Unsorted queue.
      |Amounts are decimal strings in the units of their asset (never numbers). Dates and times follow the wallet's time zone. Ids are strings and come from the list operations.
      |Updating an entry needs its current version: read the entry first, send that version back, and read it again if the update is refused as outdated.""".stripMargin

  val AdminInstructions: String =
    """The global reference data of a WalletState server: assets (currencies, crypto, stocks, bonds, funds), their market prices, the price jobs that load them, bond terms, distributions and icons.
      |This data belongs to no wallet and every wallet reads it, so a change reaches every wallet: read the current value before you replace or delete it.
      |Prices and amounts are decimal strings (never numbers). Ids are strings and come from the list operations.""".stripMargin

  /** What a request asks the server to do. */
  enum Call {
    case Initialize(requestedVersion: Option[String])
    case Ping
    case ListTools
    case CallTool(name: String, arguments: Json.Obj)
    case Unknown(method: String)
    case Invalid(message: String)
  }

  def classify(method: String, params: Option[Json]): Call = {
    val obj = params.collect { case o: Json.Obj => o }
    method match {
      case "initialize" =>
        Call.Initialize(obj.flatMap(_.get("protocolVersion")).collect { case Json.Str(v) => v })
      case "ping"       => Call.Ping
      case "tools/list" => Call.ListTools
      case "tools/call" =>
        obj.flatMap(_.get("name")).collect { case Json.Str(n) => n } match {
          case None       => Call.Invalid("tools/call needs the tool name")
          case Some(name) =>
            obj.flatMap(_.get("arguments")) match {
              case None | Some(Json.Null)    => Call.CallTool(name, Json.Obj())
              case Some(arguments: Json.Obj) => Call.CallTool(name, arguments)
              case Some(_)                   => Call.Invalid("The arguments must be an object")
            }
        }
      case other => Call.Unknown(other)
    }
  }

  def initializeResult(
      requested: Option[String],
      serverVersion: String,
      serverName: String = ServerName,
      instructions: String = Instructions
  ): Json =
    Json.Obj(
      "protocolVersion" -> Json.Str(negotiate(requested)),
      "capabilities"    -> Json.Obj("tools" -> Json.Obj("listChanged" -> Json.Bool(false))),
      "serverInfo"      -> Json.Obj("name" -> Json.Str(serverName), "version" -> Json.Str(serverVersion)),
      "instructions"    -> Json.Str(instructions)
    )
}
