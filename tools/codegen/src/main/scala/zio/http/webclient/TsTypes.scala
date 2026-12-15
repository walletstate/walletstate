package zio.http.webclient

import online.walletstate.common.ids.IdType
import zio.schema.annotation.{discriminatorName, fieldName, noDiscriminator, simpleEnum, transientField}
import zio.schema.{Schema, StandardType, TypeId}

import scala.collection.mutable

// zio-schema → TypeScript, following how zio-schema-json encodes values with zio-http's defaults:
// `None` is written as `null`, enums of objects as strings, other enums wrapped as `{ "Case": value }`.
final class TsTypes {
  private val declarations = mutable.LinkedHashMap.empty[String, String]
  private val idNames      = mutable.SortedSet.empty[String]

  def ids: List[String]                    = idNames.toList
  def declared: List[(String, String)]     = declarations.toList
  def declaredNames: Set[String]           = declarations.keySet.toSet
  def isEmptyRecord(name: String): Boolean = declarations.get(name).exists(_.contains("Record<string, never>"))

  def id(name: String): String = { idNames += name; name }

  def of(schema: Schema[?]): String = schema match {
    case s: Schema.Lazy[?]            => of(s.schema)
    case s: Schema.Transform[?, ?, ?] =>
      s.annotations.collectFirst { case IdType(name) => name } match {
        case Some(name) => idNames += name; name
        case None       => of(s.schema)
      }
    case s: Schema.Primitive[?]              => primitive(s.standardType)
    case s: Schema.Optional[?]               => s"${of(s.schema)} | null"
    case s: Schema.Sequence[?, ?, ?]         => array(s.elementSchema)
    case s: Schema.NonEmptySequence[?, ?, ?] => array(s.elementSchema)
    case s: Schema.Set[?]                    => array(s.elementSchema)
    case s: Schema.Map[?, ?]                 => map(s.keySchema, s.valueSchema)
    case s: Schema.NonEmptyMap[?, ?]         => map(s.keySchema, s.valueSchema)
    case s: Schema.Record[?]                 => record(s)
    case s: Schema.Enum[?]                   => enumeration(s)
    case other                               => unsupported(s"schema ${other.getClass.getSimpleName}")
  }

  def nameOf(id: TypeId): String = id match {
    case TypeId.Nominal(_, _, typeName) => typeName
    case TypeId.Structural              => unsupported("structural types (give the schema a TypeId)")
  }

  private def primitive(t: StandardType[?]): String = t match {
    case StandardType.UnitType                                                   => "void"
    case StandardType.StringType | StandardType.CharType | StandardType.UUIDType => "string"
    case StandardType.BoolType                                                   => "boolean"
    case StandardType.ShortType | StandardType.IntType | StandardType.LongType | StandardType.FloatType |
        StandardType.DoubleType | StandardType.ByteType =>
      "number"
    case StandardType.BigDecimalType | StandardType.BigIntegerType =>
      unsupported(s"$t: encode decimals as strings so the web never parses them into floating point")
    case StandardType.BinaryType => unsupported("binary content")
    case _                       => "string"
  }

  private def array(element: Schema[?]): String = {
    val t = of(element)
    if (t.contains(" ")) s"readonly ($t)[]" else s"readonly $t[]"
  }

  private def map(key: Schema[?], value: Schema[?]): String = {
    val k = of(key)
    if (k != "string" && !idNames.contains(k)) unsupported(s"map keys of type $k")
    s"Readonly<Record<$k, ${of(value)}>>"
  }

  private def record(s: Schema.Record[?]): String = {
    val name = nameOf(s.id)
    declare(name) {
      val fields = s.fields.filterNot(_.annotations.exists(_.isInstanceOf[transientField])).map { f =>
        val key = f.annotations.collectFirst { case fieldName(n) => n }.getOrElse(f.name)
        unwrapLazy(f.schema) match {
          case o: Schema.Optional[?] => s"  readonly $key?: ${of(o.schema)} | null;"
          case other                 => s"  readonly $key: ${of(other)};"
        }
      }
      if (fields.isEmpty) s"export type $name = Record<string, never>;"
      else fields.mkString(s"export interface $name {\n", "\n", "\n}")
    }
  }

  private def enumeration(s: Schema.Enum[?]): String = {
    val name  = nameOf(s.id)
    val cases = s.cases.filterNot(_.annotations.exists(_.isInstanceOf[transientField]))
    declare(name) {
      val body =
        if (s.annotations.exists(_.isInstanceOf[simpleEnum])) cases.map(c => s"'${c.caseName}'")
        else {
          val discriminator = s.annotations.collectFirst { case discriminatorName(n) => n }
          val plain         = s.annotations.exists(_.isInstanceOf[noDiscriminator])
          cases.map { c =>
            discriminator match {
              case Some(d) if isEmptyRecord(c.schema) => s"{ readonly $d: '${c.caseName}' }"
              case Some(d)                            => s"({ readonly $d: '${c.caseName}' } & ${of(c.schema)})"
              case None if plain                      => of(c.schema)
              case None                               => s"{ readonly ${c.caseName}: ${of(c.schema)} }"
            }
          }
        }
      body.mkString(s"export type $name =\n  | ", "\n  | ", ";")
    }
  }

  private def isEmptyRecord(s: Schema[?]): Boolean = unwrapLazy(s) match {
    case r: Schema.Record[?] => r.fields.forall(_.annotations.exists(_.isInstanceOf[transientField]))
    case _                   => false
  }

  private def declare(name: String)(render: => String): String = {
    declarations.get(name) match {
      case None =>
        declarations(name) = ""
        declarations(name) = render
      case Some(existing) if existing.nonEmpty && existing != render =>
        unsupported(s"two different types named $name (generic types need distinct TypeIds)")
      case Some(_) => ()
    }
    name
  }

  private def unwrapLazy(s: Schema[?]): Schema[?] = s match {
    case l: Schema.Lazy[?] => unwrapLazy(l.schema)
    case other             => other
  }

  private def unsupported(what: String): Nothing =
    throw new IllegalArgumentException(s"Web client generator does not support $what")
}
