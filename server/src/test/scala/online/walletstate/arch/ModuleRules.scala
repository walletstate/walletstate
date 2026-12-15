package online.walletstate.arch

import com.tngtech.archunit.base.DescribedPredicate
import com.tngtech.archunit.core.domain.{JavaClass, JavaClasses, JavaMethodCall}
import com.tngtech.archunit.core.domain.JavaClass.Predicates.resideInAPackage
import com.tngtech.archunit.lang.ArchRule
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses

import scala.jdk.CollectionConverters.*

// Module boundaries from coding-rules.md §1, parameterised so fixtures can exercise them.
final case class ModuleRules(
    root: String,
    modules: List[String],
    areas: Map[String, List[String]] = Map.empty,
    newWalletCreator: String = "wallets.management"
) {

  private def pkg(name: String): String = s"$root.$name.."

  // The root package holds the bootstrap (Main, server, contract); nothing may depend on it.
  private val bootstrap: DescribedPredicate[JavaClass] = resideInAPackage(root)

  private def anyOf(names: List[String]): DescribedPredicate[JavaClass] =
    names.map(n => resideInAPackage(pkg(n))).reduceOption(_.or(_)).getOrElse(DescribedPredicate.alwaysFalse())

  val kernelDependsOnNothing: ArchRule =
    noClasses()
      .that()
      .resideInAPackage(pkg("common"))
      .should()
      .dependOnClassesThat(anyOf("auth" :: "mcp" :: modules).or(bootstrap))
      .allowEmptyShould(true)
      .because("the kernel depends on no other server module")

  val authDependsOnlyOnKernel: ArchRule =
    noClasses()
      .that()
      .resideInAPackage(pkg("auth"))
      .should()
      .dependOnClassesThat(anyOf("mcp" :: modules).or(bootstrap))
      .allowEmptyShould(true)
      .because("auth depends only on the kernel")

  val mcpDependsOnlyOnKernelAndAuth: ArchRule =
    noClasses()
      .that()
      .resideInAPackage(pkg("mcp"))
      .should()
      .dependOnClassesThat(anyOf(modules).or(bootstrap))
      .allowEmptyShould(true)
      .because("the MCP endpoint depends only on the kernel and auth: it reaches the modules through their routes")

  val modulesDoNotUseMcp: ArchRule =
    noClasses()
      .that(anyOf(modules))
      .should()
      .dependOnClassesThat(resideInAPackage(pkg("mcp")))
      .allowEmptyShould(true)
      .because("the MCP endpoint is wired in the server over the API; no module depends on it")

  val modulesUseOthersOnlyThroughApi: List[ArchRule] =
    modules.map { module =>
      val foreignInternals = modules
        .filterNot(_ == module)
        .map(other => resideInAPackage(pkg(other)).and(DescribedPredicate.not(resideInAPackage(pkg(s"$other.api")))))
        .reduceOption(_.or(_))
        .getOrElse(DescribedPredicate.alwaysFalse())
      noClasses()
        .that()
        .resideInAPackage(pkg(module))
        .should()
        .dependOnClassesThat(foreignInternals.or(bootstrap))
        .allowEmptyShould(true)
        .because(s"$module may use other modules only through their api packages")
    }

  val domainIsPure: ArchRule =
    noClasses()
      .that()
      .resideInAPackage(s"$root..domain..")
      .should()
      .dependOnClassesThat()
      .resideInAnyPackage("zio.http..", "io.getquill..", "zio.json..")
      .allowEmptyShould(true)
      .because("domain code depends on neither HTTP, database nor JSON libraries")

  // A module is split into layers directly, or per area when it declares areas.
  private val layerUnits: List[String] = modules.flatMap(m => areas.get(m).fold(List(m))(_.map(a => s"$m.$a")))

  private def anyOfPredicates(ps: List[DescribedPredicate[JavaClass]]): DescribedPredicate[JavaClass] =
    ps.reduce((a, b) => a.or(b))

  private def layer(unit: String, name: String): DescribedPredicate[JavaClass] = resideInAPackage(pkg(s"$unit.$name"))

  // http -> service -> db -> domain: a layer may not depend on the ones above it.
  val layersInsideUnits: List[ArchRule] =
    layerUnits.flatMap { unit =>
      List(
        "domain"  -> List("db", "service", "http"),
        "db"      -> List("service", "http"),
        "service" -> List("http")
      ).map { (lower, uppers) =>
        noClasses()
          .that(layer(unit, lower))
          .should()
          .dependOnClassesThat(anyOfPredicates(uppers.map(layer(unit, _))))
          .allowEmptyShould(true)
          .because(s"in $unit, $lower may not depend on ${uppers.mkString(", ")}")
      }
    }

  private val QuillName = "online.walletstate.common.db.WalletStateQuill"

  private def callOf(method: String, ownerOk: JavaClass => Boolean): DescribedPredicate[JavaMethodCall] =
    DescribedPredicate.describe(
      s"call $method",
      (c: JavaMethodCall) => c.getName == method && ownerOk(c.getTargetOwner)
    )

  val newWalletOnlyFromItsCreator: ArchRule =
    noClasses()
      .that(DescribedPredicate.not(resideInAPackage(pkg(newWalletCreator))).and(DescribedPredicate.not(resideInAPackage(pkg("common.db")))))
      .should()
      .callMethodWhere(callOf("inNewWallet", _.getName == QuillName))
      .allowEmptyShould(true)
      .because(s"only $newWalletCreator may open a transaction for a new wallet")

  val transactionsOnlyThroughKernelHelpers: ArchRule =
    noClasses()
      .that(DescribedPredicate.not(resideInAPackage(pkg("common.db"))))
      .should()
      .callMethodWhere(callOf("transaction", o => o.getName == QuillName || o.getName.startsWith("io.getquill")))
      .allowEmptyShould(true)
      .because("transactions are opened only by the helpers of WalletStateQuill")

  private val registryInternals: DescribedPredicate[JavaClass] =
    resideInAPackage(pkg(s"$newWalletCreator.db"))
      .or(DescribedPredicate.describe(
        "registry entities",
        (c: JavaClass) =>
          c.getName.matches(s"${java.util.regex.Pattern.quote(s"$root.$newWalletCreator.domain.")}(Wallet|WalletUser|WalletInvite)(\\$$.*)?")
      ))

  val registryOnlyInItsArea: ArchRule =
    noClasses()
      .that(DescribedPredicate.not(resideInAPackage(pkg(newWalletCreator))))
      .should()
      .dependOnClassesThat(registryInternals)
      .allowEmptyShould(true)
      .because(s"the wallet registry is read and written only by $newWalletCreator")

  val all: List[ArchRule] = kernelDependsOnNothing :: authDependsOnlyOnKernel :: mcpDependsOnlyOnKernelAndAuth :: modulesDoNotUseMcp ::
    domainIsPure :: newWalletOnlyFromItsCreator ::
    registryOnlyInItsArea ::
    transactionsOnlyThroughKernelHelpers :: modulesUseOthersOnlyThroughApi ::: layersInsideUnits

  def violations(classes: JavaClasses): List[String] =
    all.flatMap { rule =>
      val result = rule.evaluate(classes)
      if (result.hasViolation) result.getFailureReport.getDetails.asScala.toList else Nil
    }
}
