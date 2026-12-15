package online.walletstate.imports.http

import zio.*
import zio.http.MediaType
import zio.http.codec.{BinaryCodecWithSchema, HttpContentCodec}
import zio.schema.Schema
import zio.schema.codec.{BinaryCodec, DecodeError}
import zio.stream.ZPipeline

import java.nio.charset.StandardCharsets
import scala.collection.immutable.ListMap

/** A body read as the UTF-8 text it is, whatever its media type says (or none). */
object RawText {

  private val binary: BinaryCodec[String] = new BinaryCodec[String] {
    def decode(whole: Chunk[Byte]): Either[DecodeError, String] = Right(new String(whole.toArray, StandardCharsets.UTF_8))
    def encode(value: String): Chunk[Byte]                      = Chunk.fromArray(value.getBytes(StandardCharsets.UTF_8))

    def streamDecoder: ZPipeline[Any, DecodeError, Byte, String] =
      ZPipeline.utf8Decode.mapError(e => DecodeError.ReadError(Cause.fail(e), e.getMessage))

    def streamEncoder: ZPipeline[Any, Nothing, String, Byte] = ZPipeline.map[String, Chunk[Byte]](encode).flattenChunks
  }

  val codec: HttpContentCodec[String] =
    HttpContentCodec.Choices(ListMap(MediaType.any -> BinaryCodecWithSchema(binary, Schema[String])))
}
