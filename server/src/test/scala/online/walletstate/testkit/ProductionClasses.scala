package online.walletstate.testkit

import com.tngtech.archunit.core.importer.{ClassFileImporter, ImportOption, Location}
import com.tngtech.archunit.core.domain.JavaClasses

// sbt 2 runs tests from `*-tests.jar`, which ArchUnit's DO_NOT_INCLUDE_TESTS does not recognise.
object ProductionClasses {
  val option: ImportOption = (location: Location) =>
    ImportOption.Predefined.DO_NOT_INCLUDE_TESTS.includes(location) && !location.contains("-tests.jar")

  def load: JavaClasses = new ClassFileImporter().withImportOption(option).importPackages("online.walletstate")
}
