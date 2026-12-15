package online.walletstate.common.errors

import java.time.{Instant, LocalDate}
import java.util.UUID
import scala.compiletime.{erasedValue, summonInline}
import scala.deriving.Mirror

trait Example[A] {
  def value: A
}

object Example {
  def of[A](a: A): Example[A] = new Example[A] { val value: A = a }

  given Example[String]     = of("string")
  given Example[Int]        = of(0)
  given Example[Long]       = of(0L)
  given Example[Boolean]    = of(true)
  given Example[BigDecimal] = of(BigDecimal("100.00"))
  given Example[UUID]       = of(UUID.fromString("0190c0de-7a1b-7c3d-8e4f-5a6b7c8d9e0f"))
  given Example[Instant]    = of(Instant.parse("2026-01-01T00:00:00Z"))
  given Example[LocalDate]  = of(LocalDate.parse("2026-01-01"))

  given [A](using a: Example[A]): Example[Option[A]] = of(Some(a.value))
  given [A](using a: Example[A]): Example[List[A]]   = of(List(a.value))

  private inline def values[T <: Tuple]: Tuple =
    inline erasedValue[T] match {
      case _: EmptyTuple => EmptyTuple
      case _: (h *: t)   => summonInline[Example[h]].value *: values[t]
    }

  inline given derived[A](using m: Mirror.ProductOf[A]): Example[A] =
    of(m.fromProduct(values[m.MirroredElemTypes]))
}
