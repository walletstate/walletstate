package online.walletstate.mcp

import online.walletstate.ApiContract
import online.walletstate.auth.AccessScope
import online.walletstate.common.http.ApiLevel
import online.walletstate.testkit.Snapshot
import zio.http.Method
import zio.json.*
import zio.json.ast.Json
import zio.test.*

object ToolCatalogSpec extends ZIOSpecDefault {

  val SnapshotFile = "mcp-tools.snapshot.json"

  private val catalog = ToolCatalog.build(ApiContract.endpoints)

  private def tool(name: String): Tool = catalog.tools.find(_.name == name).getOrElse(throw new IllegalStateException(name))

  private def required(t: Tool): List[String] =
    t.inputSchema.get("required").collect { case Json.Arr(xs) => xs.toList.collect { case Json.Str(s) => s } }.getOrElse(Nil)

  private def properties(t: Tool): List[String] =
    t.inputSchema.get("properties").collect { case o: Json.Obj => o.fields.map(_._1).toList }.getOrElse(Nil)

  def spec = suite("Tool catalog")(
    test("The tools are the wallet operations with a JSON response, and no others") {
      val walletOps = ApiContract.endpoints.filter(_.level == ApiLevel.Wallet).map(_.name).toSet
      val names     = catalog.tools.map(_.name)
      val others    = ApiContract.endpoints.filterNot(_.level == ApiLevel.Wallet).map(_.name).toSet
      assertTrue(
        names.toSet == walletOps - "getIconContent",
        names.distinct.size == names.size,
        names.forall(n => !others.contains(n)),
        !names.contains("signIn"),
        !names.contains("enterWallet"),
        !names.contains("listAccessTokens"),
        !names.contains("receiveHook"),
        names.contains("createEntry"),
        names.contains("uploadIcon")
      )
    },
    test("A read-write token sees every tool, a read-only token only the reads") {
      val all   = catalog.visible(AccessScope.ReadWrite).map(_.name)
      val reads = catalog.visible(AccessScope.Read).map(_.name)
      assertTrue(
        all.size == catalog.tools.size,
        reads.contains("listEntries"),
        reads.contains("getEntry"),
        reads.contains("previewMapper"),
        !reads.contains("createEntry"),
        !reads.contains("deleteEntry"),
        !reads.contains("createSimpleEntry"),
        catalog.visible(AccessScope.Read).forall(t => t.method == Method.GET || t.name == "previewMapper"),
        catalog.find("createEntry", AccessScope.Read).isEmpty,
        catalog.find("createEntry", AccessScope.ReadWrite).isDefined,
        catalog.find("listEntries", AccessScope.Read).isDefined
      )
    },
    test("The number of tools") {
      assertTrue(catalog.visible(AccessScope.ReadWrite).size == 111, catalog.visible(AccessScope.Read).size == 46)
    },
    test("Annotations say what a tool does") {
      def hint(name: String, key: String) = tool(name).annotations.get(key)
      assertTrue(
        hint("listEntries", "readOnlyHint").contains(Json.Bool(true)),
        hint("listEntries", "idempotentHint").contains(Json.Bool(true)),
        hint("listEntries", "destructiveHint").isEmpty,
        hint("deleteEntry", "readOnlyHint").contains(Json.Bool(false)),
        hint("deleteEntry", "destructiveHint").contains(Json.Bool(true)),
        hint("deleteEntry", "idempotentHint").contains(Json.Bool(true)),
        hint("createEntry", "destructiveHint").contains(Json.Bool(false)),
        hint("createEntry", "idempotentHint").contains(Json.Bool(false)),
        hint("updateEntry", "idempotentHint").contains(Json.Bool(true)),
        hint("previewMapper", "readOnlyHint").contains(Json.Bool(true)),
        tool("listEntries").annotations.get("title").contains(Json.Str(tool("listEntries").title))
      )
    },
    test("The title is the summary and the description holds the documentation") {
      val t = tool("createSimpleEntry")
      assertTrue(
        t.title == "Record a spending, income, transfer or exchange",
        t.description.startsWith(t.title),
        t.description.contains("Spending")
      )
    },
    test("The schema of getEntry requires entryId and has no body") {
      val t = tool("getEntry")
      assertTrue(required(t) == List("entryId"), properties(t) == List("entryId"), !t.hasBody)
    },
    test("The schema of createEntry requires the body") {
      val t = tool("createEntry")
      assertTrue(required(t) == List("body"), properties(t) == List("body"), t.hasBody)
    },
    test("Query parameters are top-level properties, lists are repeated") {
      val t = tool("listEntries")
      assertTrue(
        properties(t).contains("limit"),
        properties(t).contains("cursor"),
        properties(t) == properties(t).sorted,
        properties(t).contains("tag"),
        t.queryParams.exists(q => q.name == "tag"),
        t.queryParams.exists(q => q.name == "limit" && !q.isList),
        required(t).isEmpty
      )
    },
    test("The component schemas are in $defs and the references point there") {
      val text = tool("createSimpleEntry").inputSchema.toJson
      assertTrue(!text.contains("#/components/schemas/"), text.contains("#/$defs/") || !text.contains("$ref"))
    },
    test("Arguments become the path, the query string and the body") {
      val get    = tool("getEntry").request(Json.Obj("entryId" -> Json.Str("42")))
      val list   = tool("listEntries").request(Json.Obj("limit" -> Json.Num(10), "tag" -> Json.Arr(Json.Str("a=b"), Json.Str("c"))))
      val create = tool("createEntry").request(Json.Obj("body" -> Json.Obj("description" -> Json.Str("x"))))
      val delete = tool("deleteEntry").request(Json.Obj("entryId" -> Json.Str("42"), "version" -> Json.Num(3)))
      assertTrue(
        get == Right(ToolCall("/api/entries/42", None)),
        list == Right(ToolCall("/api/entries?limit=10&tag=a%3Db&tag=c", None)),
        create == Right(ToolCall("/api/entries", Some("""{"description":"x"}"""))),
        delete == Right(ToolCall("/api/entries/42?version=3", None))
      )
    },
    test("Dot segments are not path values, large numbers are plain") {
      assertTrue(
        tool("getEntry").request(Json.Obj("entryId" -> Json.Str(".."))).isLeft,
        tool("getEntry").request(Json.Obj("entryId" -> Json.Str("."))).isLeft,
        tool("getEntry").request(Json.Obj("entryId" -> Json.Str("a.b"))).isRight,
        tool("listEntries").request(Json.Obj("limit" -> Json.Num(new java.math.BigDecimal("1E+3")))) ==
          Right(ToolCall("/api/entries?limit=1000", None))
      )
    },
    test("A missing path parameter is not a request") {
      assertTrue(tool("getEntry").request(Json.Obj()).isLeft)
    },
    test("The tool list of three operations matches the snapshot") {
      val shown  = Json.Arr(List("listEntries", "createSimpleEntry", "getEntry").map(n => tool(n).json)*)
      val pretty = shown.toJsonPretty + "\n"
      assertTrue(Snapshot.check(SnapshotFile, pretty).isEmpty)
    }
  )
}
