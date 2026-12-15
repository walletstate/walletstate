package online.walletstate.imports.domain

/** A parsed JSON document as the engine reads it; the service layer builds it from the payload text. */
enum Node {
  case Obj(fields: Map[String, Node])
  case Arr(items: List[Node])
  case Str(value: String)
  case Num(value: BigDecimal)
  case Bool(value: Boolean)
  case Null
}

enum PathSegment {
  case Key(name: String)
  case Index(position: Int)
}

/**
 * A path of dot-separated keys with `[n]` indexes (`data.statementItem`, `result.list[0].id`); a leading `$` (`$.data.account`) makes it start at the
 * root of the payload instead of the item. No filters, no wildcards.
 */
final case class JsonPath(fromRoot: Boolean, segments: List[PathSegment]) {

  /** The node the path leads to, from `item` (or from `root` when the path starts at the root). */
  def get(root: Node, item: Node): Option[Node] =
    segments.foldLeft(Option(if (fromRoot) root else item)) { (current, segment) =>
      current.flatMap { node =>
        (segment, node) match {
          case (PathSegment.Key(name), Node.Obj(fields))                           => fields.get(name)
          case (PathSegment.Index(i), Node.Arr(items)) if i >= 0 && i < items.size => Some(items(i))
          case _                                                                   => None
        }
      }
    }
}

object JsonPath {
  val Root: JsonPath = JsonPath(fromRoot = false, Nil)

  private val Index = "\\[(\\d{1,6})\\]".r

  /** `None` when the text is not a path: an empty key, an unclosed or non-numeric index, a stray bracket. The empty text is the item itself. */
  def parse(text: String): Option[JsonPath] = {
    val trimmed          = text.trim
    val (fromRoot, rest) =
      if (trimmed == "$") (true, "")
      else if (trimmed.startsWith("$.") || trimmed.startsWith("$[")) (true, trimmed.drop(if (trimmed.startsWith("$.")) 2 else 1))
      else (false, trimmed)
    if (rest.isEmpty) Some(JsonPath(fromRoot, Nil))
    else segments(rest, first = true).map(JsonPath(fromRoot, _))
  }

  private def segments(rest: String, first: Boolean): Option[List[PathSegment]] =
    if (rest.isEmpty) Some(Nil)
    else if (rest.startsWith("[")) {
      Index.findPrefixOf(rest) match {
        case Some(index) =>
          segments(rest.drop(index.length), first = false).map(PathSegment.Index(index.drop(1).dropRight(1).toInt) :: _)
        case None => None
      }
    } else {
      val body = if (rest.startsWith(".") && !first) rest.drop(1) else rest
      if (rest.startsWith(".") && first) None
      else {
        val end  = body.indexWhere(c => c == '.' || c == '[' || c == ']')
        val key  = if (end < 0) body else body.take(end)
        val tail = if (end < 0) "" else body.drop(end)
        if (key.isEmpty || key.exists(_.isWhitespace) || tail.startsWith("]") || (tail.startsWith(".") && tail.length == 1)) None
        else segments(tail, first = false).map(PathSegment.Key(key) :: _)
      }
    }
}
