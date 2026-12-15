package online.walletstate.mcp

import zio.json.*
import zio.json.ast.Json
import zio.test.*

object McpProtocolSpec extends ZIOSpecDefault {

  private def parse(body: String) = JsonRpc.parse(body)

  private def failure(body: String): Option[(Json, Int)] = parse(body).left.toOption.map(f => (f.id, f.code))

  def spec = suite("MCP protocol")(
    suite("Version negotiation")(
      test("A supported version is answered with itself") {
        assertTrue(McpProtocol.negotiate(Some("2025-06-18")) == "2025-06-18", McpProtocol.negotiate(Some("2025-11-25")) == "2025-11-25")
      },
      test("Anything else is answered with the latest") {
        assertTrue(
          McpProtocol.negotiate(Some("2024-11-05")) == "2025-11-25",
          McpProtocol.negotiate(Some("nonsense")) == "2025-11-25",
          McpProtocol.negotiate(None) == "2025-11-25"
        )
      }
    ),
    suite("Initialize")(
      test("The result names the server, the tools capability and the instructions") {
        val result = McpProtocol.initializeResult(Some("2025-06-18"), "1.2.3")
        assertTrue(
          result.get(zio.json.ast.JsonCursor.field("protocolVersion")) == Right(Json.Str("2025-06-18")),
          result.toJson.contains(""""name":"walletstate""""),
          result.toJson.contains(""""version":"1.2.3""""),
          result.toJson.contains(""""tools":{"""),
          result.toJson.contains("Unsorted"),
          result.toJson.contains("version")
        )
      },
      test("The instructions describe the model") {
        val text = McpProtocol.Instructions
        assertTrue(
          text.contains("double-entry"),
          text.contains("signed"),
          text.contains("Income"),
          text.contains("Expense"),
          text.contains("Unsorted"),
          text.contains("decimal strings"),
          text.contains("time zone"),
          text.contains("version")
        )
      }
    ),
    suite("Methods")(
      test("ping") {
        assertTrue(McpProtocol.classify("ping", None) == McpProtocol.Call.Ping)
      },
      test("tools/list") {
        assertTrue(McpProtocol.classify("tools/list", None) == McpProtocol.Call.ListTools)
      },
      test("tools/call needs a name and takes arguments as an object") {
        val named = Json.Obj("name" -> Json.Str("listEntries"), "arguments" -> Json.Obj("limit" -> Json.Num(10)))
        assertTrue(
          McpProtocol.classify("tools/call", Some(named)) == McpProtocol.Call.CallTool("listEntries", Json.Obj("limit" -> Json.Num(10))),
          McpProtocol.classify("tools/call", Some(Json.Obj("name" -> Json.Str("listEntries")))) ==
            McpProtocol.Call.CallTool("listEntries", Json.Obj()),
          McpProtocol.classify("tools/call", Some(Json.Obj())).isInstanceOf[McpProtocol.Call.Invalid],
          McpProtocol.classify("tools/call", None).isInstanceOf[McpProtocol.Call.Invalid],
          McpProtocol
            .classify("tools/call", Some(Json.Obj("name" -> Json.Str("x"), "arguments" -> Json.Str("no"))))
            .isInstanceOf[McpProtocol.Call.Invalid]
        )
      },
      test("Anything else is unknown") {
        assertTrue(McpProtocol.classify("resources/list", None) == McpProtocol.Call.Unknown("resources/list"))
      }
    ),
    suite("JSON-RPC messages")(
      test("A request has an id, a notification has none") {
        assertTrue(
          parse("""{"jsonrpc":"2.0","id":1,"method":"ping"}""") == Right(JsonRpc.Incoming.Request(Json.Num(1), "ping", None)),
          parse("""{"jsonrpc":"2.0","id":"a-1","method":"ping"}""") == Right(JsonRpc.Incoming.Request(Json.Str("a-1"), "ping", None)),
          parse("""{"jsonrpc":"2.0","method":"notifications/initialized"}""") ==
            Right(JsonRpc.Incoming.Notification("notifications/initialized", None))
        )
      },
      test("A response from the client is not answered") {
        assertTrue(parse("""{"jsonrpc":"2.0","id":1,"result":{}}""") == Right(JsonRpc.Incoming.ClientResponse))
      },
      test("Text that is not JSON is a parse error") {
        assertTrue(failure("{not json") == Some((Json.Null, JsonRpc.ParseError)))
      },
      test("Malformed messages are invalid requests") {
        assertTrue(
          failure("[1,2]") == Some((Json.Null, JsonRpc.InvalidRequest)),
          failure("""[{"jsonrpc":"2.0","id":1,"method":"ping"}]""") == Some((Json.Null, JsonRpc.InvalidRequest)),
          failure("42") == Some((Json.Null, JsonRpc.InvalidRequest)),
          failure("""{"id":1,"method":"ping"}""") == Some((Json.Num(1), JsonRpc.InvalidRequest)),
          failure("""{"jsonrpc":"1.0","id":1,"method":"ping"}""") == Some((Json.Num(1), JsonRpc.InvalidRequest)),
          failure("""{"jsonrpc":"2.0","id":1}""") == Some((Json.Num(1), JsonRpc.InvalidRequest)),
          failure("""{"jsonrpc":"2.0","id":null,"method":"ping"}""") == Some((Json.Null, JsonRpc.InvalidRequest)),
          failure("""{"jsonrpc":"2.0","id":true,"method":"ping"}""") == Some((Json.Null, JsonRpc.InvalidRequest)),
          failure("""{"jsonrpc":"2.0","id":1,"method":7}""") == Some((Json.Num(1), JsonRpc.InvalidRequest)),
          failure("""{"jsonrpc":"2.0","id":1,"method":"ping","params":5}""") == Some((Json.Num(1), JsonRpc.InvalidRequest))
        )
      },
      test("Results and errors carry the request's id") {
        val ok  = JsonRpc.result(Json.Num(7), Json.Obj())
        val bad = JsonRpc.error(Json.Str("x"), JsonRpc.MethodNotFound, "no")
        assertTrue(
          ok.toJson == """{"jsonrpc":"2.0","id":7,"result":{}}""",
          bad.toJson == """{"jsonrpc":"2.0","id":"x","error":{"code":-32601,"message":"no"}}"""
        )
      }
    )
  )
}
