package online.walletstate.arch

import com.tngtech.archunit.base.DescribedPredicate
import com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage
import com.tngtech.archunit.core.importer.ClassFileImporter
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses
import com.tngtech.archunit.library.dependencies.SlicesRuleDefinition
import online.walletstate.testkit.ProductionClasses
import zio.test.*

import scala.jdk.CollectionConverters.*

object ArchitectureSpec extends ZIOSpecDefault {

  val BoundedContexts: List[String] = List("users", "wallets", "imports", "dashboards", "marketdata", "icons", "admin")

  val Areas: Map[String, List[String]] =
    Map("wallets" ->
      List(
        "management",
        "folders",
        "assets",
        "accounts",
        "subjects",
        "entries",
        "analytics",
        "prices",
        "deposits",
        "instruments",
        "holdings",
        "bonds",
        "unsorted",
        "access"
      ))

  private def fixture(name: String) = {
    val root = s"online.walletstate.archfixtures.$name"
    ModuleRules(
      root,
      List("alpha", "beta"),
      Map("beta" -> List("first", "second")),
      newWalletCreator = "beta.first"
    ).violations(new ClassFileImporter().importPackages(root))
  }

  def spec = suite("Enforced module boundaries")(
    test("server code respects module boundaries and layering") {
      val violations = ModuleRules("online.walletstate", BoundedContexts, Areas).violations(ProductionClasses.load)
      assertTrue(violations.isEmpty)
    },
    test("the price jobs are reached only by admin, and only through marketdata.api") {
      val classes = ProductionClasses.load
      val others  = noClasses()
        .that()
        .resideInAnyPackage(
          "online.walletstate.users..",
          "online.walletstate.wallets..",
          "online.walletstate.imports..",
          "online.walletstate.icons..",
          "online.walletstate.common..",
          "online.walletstate.auth..",
          "online.walletstate.mcp.."
        )
        .should()
        .dependOnClassesThat()
        .resideInAPackage("online.walletstate.marketdata..")
        .allowEmptyShould(true)
        .evaluate(classes)
      val admin = noClasses()
        .that()
        .resideInAPackage("online.walletstate.admin..")
        .should()
        .dependOnClassesThat(
          resideInAPackage("online.walletstate.marketdata..").and(DescribedPredicate.not(resideInAPackage("online.walletstate.marketdata.api..")))
        )
        .allowEmptyShould(true)
        .evaluate(classes)
      val uses = classes.asScala.exists(c =>
        c.getPackageName.startsWith("online.walletstate.admin") && c.getDirectDependenciesFromSelf.asScala.exists(
          _.getTargetClass.getPackageName.startsWith("online.walletstate.marketdata.api")
        )
      )
      assertTrue(!others.hasViolation, !admin.hasViolation, uses)
    },
    test("area domains are free of cycles") {
      val result = SlicesRuleDefinition
        .slices()
        .matching("online.walletstate.wallets.(*).domain..")
        .should()
        .beFreeOfCycles()
        .allowEmptyShould(true)
        .evaluate(ProductionClasses.load)
      assertTrue(!result.hasViolation)
    },
    test("import of another module's internals fails") {
      val violations = fixture("internals")
      assertTrue(violations.exists(v => v.contains("BetaService") && v.contains("AlphaInternal")))
    },
    test("the MCP endpoint reaches the modules only through the API, and no module reaches it") {
      val violations = fixture("mcpbad")
      assertTrue(
        violations.exists(v => v.contains("McpEdge") && v.contains("AlphaApi")),
        violations.exists(v => v.contains("AlphaService") && v.contains("McpEdge"))
      )
    },
    test("use through the published api, kernel and auth passes") {
      assertTrue(fixture("good").isEmpty)
    },
    test("an area's internals are reachable from another module only through the module api") {
      val violations = fixture("areas")
      assertTrue(violations.exists(v => v.contains("AlphaService") && v.contains("BetaFirstService")))
    },
    test("types and services published in the module api can be used by another module") {
      assertTrue(fixture("published").isEmpty)
    },
    test("layers inside an area are checked per area") {
      val violations = fixture("areas")
      assertTrue(
        violations.exists(v => v.contains("FirstDb") && v.contains("FirstService")),
        !violations.exists(v => v.contains("SecondService") && v.contains("FirstService"))
      )
    },
    test("layering violation fails") {
      val violations = fixture("layering")
      assertTrue(
        violations.exists(v => v.contains("common.Kernel") && v.contains("AlphaApi")),
        violations.exists(v => v.contains("auth.Auth") && v.contains("AlphaApi")),
        violations.exists(v => v.contains("domain.Model") && v.contains("zio.http"))
      )
    },
    test("only the wallet creator opens a transaction for a new wallet") {
      val violations = fixture("transactions")
      assertTrue(
        violations.exists(v => v.contains("AlphaNewWallet") && v.contains("inNewWallet")),
        !violations.exists(v => v.contains("BetaNewWallet"))
      )
    },
    test("the wallet registry is reachable only from its own area") {
      val violations = fixture("transactions")
      assertTrue(
        violations.exists(v => v.contains("AlphaRegistry") && v.contains("RegistryDb")),
        violations.exists(v => v.contains("AlphaRegistry") && v.contains("domain.Wallet")),
        !violations.exists(v => v.contains("BetaNewWallet") && v.contains("RegistryDb"))
      )
    },
    test("only the kernel opens Quill transactions") {
      val violations = fixture("transactions")
      assertTrue(violations.exists(v => v.contains("AlphaTransaction") && v.contains("transaction")))
    },
    test("an area's domain is held to the same purity") {
      val violations = fixture("areas")
      assertTrue(violations.exists(v => v.contains("FirstModel") && v.contains("zio.http")))
    }
  )
}
