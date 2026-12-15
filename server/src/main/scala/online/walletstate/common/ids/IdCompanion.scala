package online.walletstate.common.ids

import io.getquill.MappedEncoding
import online.walletstate.common.errors.Example
import zio.*
import zio.http.codec.PathCodec
import zio.schema.Schema

abstract class IdCompanion[T](using ev: Long =:= T) {

  val typeName: String = getClass.getSimpleName.stripSuffix("$")

  def fromLong(value: Long): T = ev(value)

  extension (id: T) {
    def toLong: Long = ev.flip(id)
  }

  def parse(s: String): Either[String, T] =
    s.toLongOption.filter(_ >= 0).map(fromLong).toRight(s"Invalid id: $s")

  def path(name: String): PathCodec[T] =
    PathCodec.string(name).transformOrFailLeft(parse)(_.toLong.toString).example(typeName, example.value)

  given companion: IdCompanion[T] = this
  given schema: Schema[T]         =
    Schema[String].transformOrFail(parse, id => Right(id.toLong.toString)).annotate(IdType(typeName))
  given example: Example[T]             = Example.of(fromLong(118079435134992384L))
  given ordering: Ordering[T]           = Ordering.by(_.toLong)
  given encode: MappedEncoding[T, Long] = MappedEncoding(_.toLong)
  given decode: MappedEncoding[Long, T] = MappedEncoding(fromLong)
}
