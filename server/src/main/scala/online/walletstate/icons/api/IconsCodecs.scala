package online.walletstate.icons.api

import zio.Chunk
import zio.http.{Header, MediaType, Status}
import zio.http.codec.{HeaderCodec, HttpCodec, HttpCodecType, StatusCodec}

/** The response codecs of the icon endpoints: the picture with its own type and headers, and an upload that is `201` or `200`. */
object IconsCodecs {

  val CacheControl: String    = "private, max-age=31536000, immutable"
  val NoSniff: String         = "nosniff"
  val ContentSecurity: String = "default-src 'none'; style-src 'unsafe-inline'; sandbox"

  private def mediaType(contentType: IconContentType): MediaType =
    MediaType.forContentType(
      contentType.value
    ).orElse(MediaType.parseCustomMediaType(contentType.value)).getOrElse(MediaType.application.`octet-stream`)

  /** The picture as the body, the stored type as `Content-Type`, and the caching and security headers the picture is always served with. */
  val file: HttpCodec[HttpCodecType.ResponseType, IconFile] =
    (HttpCodec.content[Chunk[Byte]](MediaType.application.`octet-stream`) ++ HeaderCodec.contentType ++
      HeaderCodec.headerAs[String]("cache-control") ++ HeaderCodec.headerAs[String]("x-content-type-options") ++
      HeaderCodec.headerAs[String]("content-security-policy") ++ StatusCodec.Ok)
      .transformOrFail[IconFile] { case (bytes, header, _, _, _) =>
        IconContentType.from(header.mediaType.fullType).map(IconFile(_, bytes)).toRight(s"Unexpected content type ${header.mediaType.fullType}")
      }(f => Right((f.bytes, Header.ContentType(mediaType(f.contentType)), CacheControl, NoSniff, ContentSecurity)))

  private def uploaded(status: Status, created: Boolean): HttpCodec[HttpCodecType.ResponseType, UploadedIcon] =
    (HttpCodec.content[IconView] ++ StatusCodec.status(status))
      .transformOrFail[UploadedIcon](icon => Right(UploadedIcon(icon, created)))(u =>
        if (u.created == created) Right(u.icon) else Left(s"Not a $status response")
      )

  /** `201` with the icon when it is new, `200` with the existing one otherwise. */
  val upload: HttpCodec[HttpCodecType.ResponseType, UploadedIcon] = uploaded(Status.Created, created = true) | uploaded(Status.Ok, created = false)
}
