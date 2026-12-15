package online.walletstate.common.db

import io.getquill.*
import online.walletstate.common.values.Tags

/**
 * Postgres operators Quill does not know, wrapped once as `inline` extension methods for use inside typed queries. Arguments are lifted by the
 * caller; sets of values are lifted as Postgres arrays (`Seq[Long]` as `bigint[]`, `Seq[String]` as `text[]`).
 */
object PgOps {

  // `??` is the JDBC escape of the jsonb operator `?` (and `??|` of `?|`), which the driver would take for a parameter marker.
  extension (inline tags: Tags) {

    /** The `jsonb` tags have the key. */
    inline def hasKey(inline key: String): Boolean = sql"($tags ?? $key::text)".as[Boolean]

    /** The tags have any of the keys; no keys is false. */
    inline def hasAnyKey(inline keys: Seq[String]): Boolean = sql"($tags ??| $keys::text[])".as[Boolean]

    /** The tags contain any of the `{"key": "value"}` objects given as JSON text; none is false. */
    inline def containsAny(inline pairs: Seq[String]): Boolean = sql"($tags @> ANY($pairs::text[]::jsonb[]))".as[Boolean]
  }

  extension [T](inline column: T) {

    /** Case-insensitive `LIKE` with the backslash as the escape character. */
    inline def ilike(inline pattern: String): Boolean = sql"($column ILIKE $pattern::text)".as[Boolean]

    /** The column is any of the values; no values is false. */
    inline def anyOf(inline values: Seq[Long]): Boolean = sql"($column = ANY($values::bigint[]))".as[Boolean]

    /** The column is any of the texts; no texts is false. */
    inline def anyOfText(inline values: Seq[String]): Boolean = sql"($column = ANY($values::text[]))".as[Boolean]

    /** Comparisons of columns whose types (instants, opaque decimals) Quill does not compare itself. */
    inline def atLeast(inline other: T): Boolean = sql"($column >= $other)".as[Boolean]

    inline def atMost(inline other: T): Boolean = sql"($column <= $other)".as[Boolean]

    inline def below(inline other: T): Boolean = sql"($column < $other)".as[Boolean]

    inline def above(inline other: T): Boolean = sql"($column > $other)".as[Boolean]

    inline def absolute: T = sql"abs($column)".as[T]

    /** `sum(column)` inside a grouping. */
    inline def total: T = sql"sum($column)".as[T]

    /** `lower(column)`, the case-insensitive sort key of a text column. */
    inline def lower: String = sql"lower($column)".as[String]

    /** The `jsonb` object has the pair `{key: value}`. */
    inline def hasPair(inline key: String, inline value: String): Boolean =
      sql"($column @> jsonb_build_object($key::text, $value::text))".as[Boolean]

    /** The `jsonb` object has the key. */
    inline def hasField(inline key: String): Boolean = sql"($column ?? $key::text)".as[Boolean]

    /** Some value of the flat `jsonb` object equals the text. */
    inline def hasValue(inline value: String): Boolean =
      sql"EXISTS (SELECT 1 FROM jsonb_each_text($column) e WHERE e.value = $value::text)".as[Boolean]
  }

  /** The row value `(a1, a2)` is before `(b1, b2)`; the keyset comparison of a two-column sort. */
  inline def before[A, B](inline a1: A, inline a2: B)(inline b1: A, inline b2: B): Boolean = sql"(($a1, $a2) < ($b1, $b2))".as[Boolean]

  /** The row value `(a1, a2)` is after `(b1, b2)`. */
  inline def after[A, B](inline a1: A, inline a2: B)(inline b1: A, inline b2: B): Boolean = sql"(($a1, $a2) > ($b1, $b2))".as[Boolean]

  /** The row value `(a1, a2, a3)` is before `(b1, b2, b3)`. */
  inline def before[A, B, C](inline a1: A, inline a2: B, inline a3: C)(inline b1: A, inline b2: B, inline b3: C): Boolean =
    sql"(($a1, $a2, $a3) < ($b1, $b2, $b3))".as[Boolean]

  /** The row value `(a1, a2, a3)` is after `(b1, b2, b3)`. */
  inline def after[A, B, C](inline a1: A, inline a2: B, inline a3: C)(inline b1: A, inline b2: B, inline b3: C): Boolean =
    sql"(($a1, $a2, $a3) > ($b1, $b2, $b3))".as[Boolean]
}
