package online.walletstate.common.paging

import online.walletstate.common.validation.{Constraint, Rule}
import zio.prelude.Validation
import zio.schema.{Schema, TypeId}

import java.nio.charset.StandardCharsets
import java.util.Base64

enum Direction {
  case Forward, Backward
}

/** A position in a list's order (`key`) and the way to read from it: after it (`Forward`) or before it (`Backward`). */
final case class Cursor[K](key: K, direction: Direction)

/** How a list's sort key is written into a cursor token. */
trait CursorKey[K] {
  def encode(key: K): String
  def decode(raw: String): Option[K]
}

object Cursor {

  /** One opaque URL-safe token carrying the direction and the key. */
  def encode[K](cursor: Cursor[K])(using codec: CursorKey[K]): String = {
    val tag = if (cursor.direction == Direction.Forward) "F" else "B"
    Base64.getUrlEncoder.withoutPadding.encodeToString(s"$tag${codec.encode(cursor.key)}".getBytes(StandardCharsets.UTF_8))
  }

  def decode[K](token: String)(using codec: CursorKey[K]): Option[Cursor[K]] =
    try {
      val text      = new String(Base64.getUrlDecoder.decode(token), StandardCharsets.UTF_8)
      val direction = text.headOption.collect {
        case 'F' => Direction.Forward
        case 'B' => Direction.Backward
      }
      direction.flatMap(d => codec.decode(text.drop(1)).map(Cursor(_, d)))
    } catch { case _: IllegalArgumentException => None }

  def constraint[K](using CursorKey[K]): Constraint[String, Cursor[K]] = new Constraint[String, Cursor[K]] {
    val rules: List[Rule] = List(Rule.Pattern("cursor"))

    def validate(raw: String): Validation[Rule, Cursor[K]] =
      decode[K](raw).fold[Validation[Rule, Cursor[K]]](Validation.fail(Rule.Pattern("cursor")))(Validation.succeed(_))
  }
}

/** A valid paging request: the page size and where to start. */
final case class PageRequest[K](limit: Int, cursor: Option[Cursor[K]])

/** One page of a keyset-paginated list in ascending order; `next` and `prev` are cursor tokens, null at the ends. */
final case class Page[A](items: List[A], next: Option[String], prev: Option[String]) {
  def map[B](f: A => B): Page[B] = Page(items.map(f), next, prev)
}

object Page {

  /**
   * The page for `rows`: up to `limit + 1` rows read past the cursor in its direction (descending for `Backward`). The extra row means there is more
   * in the direction read; a cursor in the request means there is more the other way.
   */
  def of[R, K](rows: List[R], request: PageRequest[K])(key: R => K)(using CursorKey[K]): Page[R] = {
    val backward = request.cursor.exists(_.direction == Direction.Backward)
    val more     = rows.size > request.limit
    val read     = rows.take(request.limit)
    val items    = if (backward) read.reverse else read

    def token(row: Option[R], direction: Direction): Option[String] = row.map(r => Cursor.encode(Cursor(key(r), direction)))
    val forward                                                     = token(items.lastOption, Direction.Forward)
    val previous                                                    = token(items.headOption, Direction.Backward)

    if (backward) Page(items, forward, if (more) previous else None)
    else Page(items, if (more) forward else None, if (request.cursor.isDefined) previous else None)
  }

  /** The schema of a page of `A`; `name` is its OpenAPI component name (every page type needs its own). */
  def schema[A](name: String)(using item: Schema[A]): Schema[Page[A]] =
    Schema.CaseClass3[List[A], Option[String], Option[String], Page[A]](
      TypeId.parse(s"online.walletstate.api.$name"),
      Schema.Field("items", Schema.list(using item), get0 = (p: Page[A]) => p.items, set0 = (p: Page[A], v: List[A]) => p.copy(items = v)),
      Schema.Field(
        "next",
        Schema.option(using Schema[String]),
        get0 = (p: Page[A]) => p.next,
        set0 = (p: Page[A], v: Option[String]) => p.copy(next = v)
      ),
      Schema.Field(
        "prev",
        Schema.option(using Schema[String]),
        get0 = (p: Page[A]) => p.prev,
        set0 = (p: Page[A], v: Option[String]) => p.copy(prev = v)
      ),
      (items: List[A], next: Option[String], prev: Option[String]) => Page(items, next, prev)
    )
}
