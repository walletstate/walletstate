package online.walletstate.icons.api

import online.walletstate.common.errors.Example
import online.walletstate.common.validation.Constraint
import online.walletstate.common.values.ValueCompanion
import zio.http.codec.PathCodec

/** The content hash of an icon: the SHA-256 of its bytes as 64 lowercase hex characters. */
opaque type IconId = String

object IconId
    extends ValueCompanion[String, IconId](
      Constraint.text(maxLength = 64, pattern = Some("iconId" -> "^[0-9a-f]{64}$".r), normalize = identity)
    ) {
  given Example[IconId] = Example.of(from("0" * 64).get)

  // Not named `IconId` in the example: that would make the web client brand the path parameter, while the icon fields in bodies are plain strings.
  def path(name: String): PathCodec[IconId] =
    PathCodec.string(name).transformOrFailLeft(s => from(s).toRight(s"Invalid icon id: $s"))(_.value).example("icon", from("0" * 64).get)
}
