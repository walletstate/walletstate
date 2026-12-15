package online.walletstate.imports.http

import online.walletstate.common.validation.{Constraint, FieldViolation, Rule, Validator}
import online.walletstate.common.values.TagKey
import online.walletstate.imports.domain.*
import online.walletstate.imports.http.MatcherBody.*
import zio.prelude.Validation

import java.nio.charset.StandardCharsets
import java.util.Locale

object ImportsValidation {

  private type Check[A] = Validation[FieldViolation, A]

  private def passThrough[In, A](get: In => A): Validator[In, A] = Validator[In, A](Nil, in => Validation.succeed(get(in)))

  private def fail[A](path: String, rule: Rule): Check[A] = Validation.fail(FieldViolation(path, rule))

  private def via[A, B](path: String, constraint: Constraint[A, B], raw: A): Check[B] =
    constraint.validate(raw).mapError(FieldViolation(path, _))

  private def under[A](prefix: String)(check: Check[A]): Check[A] =
    check.mapError(v => v.copy(field = if (v.field.isEmpty) prefix else if (v.field.startsWith("[")) prefix + v.field else s"$prefix.${v.field}"))

  private def docs(path: String, rules: List[Rule]): List[FieldViolation] = rules.map(FieldViolation(path, _))

  // ---- lookups

  private val exactMatcher: Validator[ExactMatcherBody, Matcher] =
    Validator(Validator.field("text", (b: ExactMatcherBody) => b.text, MatchText.constraint))(Matcher.ExactMatch(_))

  private val keywordMatcher: Validator[KeywordMatcherBody, Matcher] =
    Validator(Validator.field("text", (b: KeywordMatcherBody) => b.text, MatchText.constraint))(Matcher.KeywordMatch(_))

  private val rangeMatcher: Validator[RangeMatcherBody, Matcher] =
    Validator(
      Validator.field("from", (b: RangeMatcherBody) => b.from, RangeBound.constraint),
      Validator.field("to", (b: RangeMatcherBody) => b.to, RangeBound.constraint)
    )(Matcher.RangeMatch(_, _))

  private val matcher: Validator[MatcherBody, Matcher] =
    Validator(
      (exactMatcher.fields ++ keywordMatcher.fields ++ rangeMatcher.fields).distinct,
      {
        case b: ExactMatcherBody   => exactMatcher.run(b)
        case b: KeywordMatcherBody => keywordMatcher.run(b)
        case b: RangeMatcherBody   => rangeMatcher.run(b)
      }
    )

  private def decimal(raw: String): Option[BigDecimal] = RangeBound.from(raw).map(RangeBound.value)

  private def ordered(m: MatcherBody): Boolean = m match {
    case RangeMatcherBody(from, to) => decimal(from).zip(decimal(to)).forall((f, t) => f <= t)
    case _                          => true
  }

  private def matcherKey(m: MatcherBody): String = m match {
    case ExactMatcherBody(t)    => s"exact:${t.trim.toLowerCase(Locale.ROOT)}"
    case KeywordMatcherBody(t)  => s"keyword:${t.trim.toLowerCase(Locale.ROOT)}"
    case RangeMatcherBody(f, t) =>
      s"range:${decimal(f).map(_.bigDecimal.stripTrailingZeros).getOrElse(f)}:${decimal(t).map(_.bigDecimal.stripTrailingZeros).getOrElse(t)}"
  }

  private val entry: Validator[LookupEntryBody, LookupEntry] =
    Validator(
      Validator.nested("match", (e: LookupEntryBody) => e.`match`, matcher),
      passThrough[LookupEntryBody, TargetId](_.target)
    )(LookupEntry(_, _)).ensure[LookupEntryBody]("match", Rule.NotBefore("from"))(e => ordered(e.`match`))

  private def entries[In](get: In => List[LookupEntryBody]): Validator[In, List[LookupEntry]] =
    Validator(
      Validator.field("entries", get, Constraint.size[LookupEntryBody](maxLength = Lookup.MaxEntries)),
      Validator.each("entries", get, entry),
      Validator.unique("entries", get, (e: LookupEntryBody) => matcherKey(e.`match`), ".match")
    )((_, es, _) => es)

  val createLookup: Validator[LookupBody, NewLookup] =
    Validator(
      Validator.field("name", (b: LookupBody) => b.name, LookupName.constraint),
      Validator.field("target", (b: LookupBody) => b.target, LookupTarget.constraint),
      entries[LookupBody](_.entries),
      passThrough[LookupBody, Option[TargetId]](_.default)
    )(NewLookup(_, _, _, _))

  val updateLookup: Validator[LookupUpdateBody, LookupEdit] =
    Validator(
      Validator.field("name", (b: LookupUpdateBody) => b.name, LookupName.constraint),
      entries[LookupUpdateBody](_.entries),
      passThrough[LookupUpdateBody, Option[TargetId]](_.default)
    )(LookupEdit(_, _, _))

  // ---- mappers

  private val FieldTypes = FieldType.values.toList

  private def fieldsOf(b: MapperBody): Map[String, FieldType] =
    b.extract.fields.flatMap(f => FieldType.constraint.validate(f.`type`).toOption.map(f.name.trim -> _)).toMap

  private val transformDocs: List[FieldViolation] =
    docs("transform.scale", Constraint.range(0, Transform.MaxScale).rules) ++ docs("transform.format", DateFormat.constraint.rules)

  private def transformOf(tpe: FieldType, t: TransformBody): Check[Transform] = tpe match {
    case FieldType.Text   => Validation.succeed(Transform.Plain)
    case FieldType.Number =>
      via("transform.scale", Constraint.range(0, Transform.MaxScale), t.scale).map(Transform(t.decimalComma, _, t.negate, None))
    case FieldType.DateTime =>
      t.format match {
        case None    => fail("transform.format", Rule.Required)
        case Some(f) => via("transform.format", DateFormat.constraint, f).map(d => Transform(decimalComma = false, 0, negate = false, Some(d)))
      }
  }

  private val sourceDocs: List[FieldViolation] =
    docs("source", FieldSource.constraint.rules) ++
      List(FieldViolation("source", Rule.Pattern("jsonPath")), FieldViolation("source", Rule.Pattern("columnNumber")))

  private def sourceOf(format: Option[MapperFormat], header: Boolean, raw: String): Check[FieldSource] =
    via("source", FieldSource.constraint, raw).flatMap { source =>
      val text = FieldSource.value(source)
      format match {
        case Some(MapperFormat.Json) if JsonPath.parse(text).forall(_.segments.isEmpty) => fail("source", Rule.Pattern("jsonPath"))
        case Some(MapperFormat.Csv) if !header && !text.toIntOption.exists(_ >= 1)      => fail("source", Rule.Pattern("columnNumber"))
        case _                                                                          => Validation.succeed(source)
      }
    }

  private def fieldValidator(format: Option[MapperFormat], header: Boolean): Validator[FieldBody, Field] =
    Validator(
      docs("name", FieldName.constraint.rules) ++ sourceDocs ++ docs("type", FieldType.constraint.rules) ++ transformDocs,
      f => {
        val tpe = via("type", FieldType.constraint, f.`type`)
        Validation.validateWith(
          via("name", FieldName.constraint, f.name),
          sourceOf(format, header, f.source),
          tpe,
          tpe.fold(_ => Validation.succeed(Transform.Plain), transformOf(_, f.transform))
        )(Field(_, _, _, _))
      }
    )

  private def optionalIn[A](path: String, raw: Option[A], allowed: Boolean): Check[Unit] =
    if (raw.isDefined && !allowed) fail(path, Rule.Conflicts("format")) else Validation.unit

  private def required[A](path: String, raw: Option[A]): Check[A] = raw.fold[Check[A]](fail(path, Rule.Required))(Validation.succeed(_))

  private val extractDocs: List[FieldViolation] =
    docs("extract.itemsPath", ItemsPath.constraint.rules :+ Rule.Required) ++
      docs("extract.delimiter", Delimiter.constraint.rules :+ Rule.Required) ++
      docs("extract.header", List(Rule.Required)) ++
      docs("extract.skipRows", Constraint.range(0, ExtractConfig.MaxSkipRows).rules :+ Rule.Required) ++
      docs("extract.fields", Constraint.size[FieldBody](1, ExtractConfig.MaxFields).rules) ++
      List(FieldViolation("extract.fields[]", Rule.Unique)) ++
      fieldValidator(None, true).fields.map(v => v.copy(field = s"extract.fields[].${v.field}"))

  private def extractOf(b: MapperBody): Check[ExtractConfig] = {
    val e      = b.extract
    val format = MapperFormat.constraint.validate(b.format).toOption
    val json   = format.contains(MapperFormat.Json)
    val csv    = format.contains(MapperFormat.Csv)
    val header = e.header.getOrElse(true)

    val itemsPath: Check[Option[ItemsPath]] =
      if (json) required("itemsPath", e.itemsPath).flatMap(via("itemsPath", ItemsPath.constraint, _)).map(Some(_))
      else optionalIn("itemsPath", e.itemsPath, allowed = format.isEmpty).as(None)
    val delimiter: Check[Option[Delimiter]] =
      if (csv) required("delimiter", e.delimiter).flatMap(via("delimiter", Delimiter.constraint, _)).map(Some(_))
      else optionalIn("delimiter", e.delimiter, allowed = format.isEmpty).as(None)
    val headerFlag: Check[Option[Boolean]] =
      if (csv) required("header", e.header).map(Some(_)) else optionalIn("header", e.header, allowed = format.isEmpty).as(None)
    val skipRows: Check[Option[Int]] =
      if (csv) required("skipRows", e.skipRows).flatMap(via("skipRows", Constraint.range(0, ExtractConfig.MaxSkipRows), _)).map(Some(_))
      else optionalIn("skipRows", e.skipRows, allowed = format.isEmpty).as(None)

    val items  = Validator.each("fields", (_: Unit) => e.fields, fieldValidator(format, header)).run(())
    val fields = Validation.validateWith(
      via("fields", Constraint.size[FieldBody](1, ExtractConfig.MaxFields), e.fields),
      items,
      Validator.unique("fields", (_: Unit) => e.fields, (f: FieldBody) => f.name.trim, ".name").run(())
    )((_, fs, _) => fs)

    under("extract")(Validation.validateWith(itemsPath, delimiter, headerFlag, skipRows, fields)(ExtractConfig(_, _, _, _, _)))
  }

  private val bindingsDocs: List[FieldViolation] =
    List("account", "amount", "asset", "datetime", "description").map(n => FieldViolation(s"bindings.$n", Rule.OneOf(Nil))) ++
      docs("bindings.counterpart.fields", Constraint.size[String](1, CounterpartBinding.MaxFields).rules) ++
      docs("bindings.fees", Constraint.size[FeeBindingBody](maxLength = FeeBinding.MaxFees).rules) ++
      docs("bindings.tags", Constraint.size[TagBindingBody](maxLength = TagBinding.MaxTags).rules) ++
      docs("bindings.tags[].key", TagKey.constraint.rules) ++ List(FieldViolation("bindings.tags[]", Rule.Unique))

  private def bindingsOf(b: MapperBody): Check[Bindings] = {
    val types = fieldsOf(b)

    // A reference to a field by name, of one of the types given.
    def ref(path: String, name: String, allowed: Set[FieldType]): Check[FieldName] = {
      val candidates = types.collect { case (n, t) if allowed.contains(t) => n }.toList.sorted
      if (types.get(name.trim).exists(allowed.contains)) via(path, FieldName.constraint, name)
      else fail(path, Rule.OneOf(candidates))
    }
    val any   = FieldTypes.toSet
    val label = Set(FieldType.Text, FieldType.Number)

    def optRef(path: String, name: Option[String], allowed: Set[FieldType]): Check[Option[FieldName]] =
      name.fold[Check[Option[FieldName]]](Validation.succeed(None))(ref(path, _, allowed).map(Some(_)))

    // Either a fixed id or a lookup over a field.
    def source[F, L](path: String, fixed: Option[F], lookup: Option[L], field: Option[String]): Check[(Option[L], Option[FieldName], Option[F])] =
      (fixed, lookup, field) match {
        case (Some(_), None, None)    => Validation.succeed((None, None, fixed))
        case (None, Some(_), Some(f)) => ref(s"$path.field", f, label).map(n => (lookup, Some(n), None))
        case (Some(_), _, _)          => fail(s"$path.fixed", Rule.Conflicts("lookup"))
        case (None, Some(_), None)    => fail(s"$path.field", Rule.Required)
        case (None, None, Some(_))    => fail(s"$path.lookup", Rule.Required)
        case (None, None, None)       => fail(path, Rule.Required)
      }

    val a       = b.bindings
    val account =
      source("account", a.account.fixed, a.account.lookup, a.account.field).map((l, f, x) => AccountBinding(l, f, x))
    val asset: Check[Option[AssetBinding]] =
      a.asset.fold[Check[Option[AssetBinding]]](Validation.succeed(None))(s =>
        source("asset", s.fixed, s.lookup, s.field).map((l, f, x) => Some(AssetBinding(l, f, x)))
      )
    val counterpart: Check[Option[CounterpartBinding]] =
      a.counterpart.fold[Check[Option[CounterpartBinding]]](Validation.succeed(None)) { c =>
        under("counterpart")(
          Validation.validateWith(
            via("fields", Constraint.size[String](1, CounterpartBinding.MaxFields), c.fields),
            Validation.validateAll(c.fields.zipWithIndex.map((f, i) => ref(s"fields[$i]", f, label))).map(_.toList)
          )((_, fs) => Some(CounterpartBinding(c.lookup, fs)))
        )
      }
    val fees = Validation.validateWith(
      via("bindings.fees", Constraint.size[FeeBindingBody](maxLength = FeeBinding.MaxFees), a.fees),
      Validation.validateAll(a.fees.zipWithIndex.map((f, i) =>
        ref(s"bindings.fees[$i].field", f.field, Set(FieldType.Number)).map(FeeBinding(_, f.category))
      ))
        .map(_.toList)
    )((_, fs) => fs)
    val tags = Validation.validateWith(
      via("bindings.tags", Constraint.size[TagBindingBody](maxLength = TagBinding.MaxTags), a.tags),
      Validation.validateAll(a.tags.zipWithIndex.map { (t, i) =>
        Validation.validateWith(
          via(s"bindings.tags[$i].key", TagKey.constraint, t.key),
          ref(s"bindings.tags[$i].field", t.field, any)
        )(TagBinding(_, _))
      }).map(_.toList),
      Validator.unique("bindings.tags", (_: Unit) => a.tags, (t: TagBindingBody) => t.key.trim, ".key").run(())
    )((_, ts, _) => ts)

    val head = Validation.validateWith(
      under("bindings")(account),
      ref("bindings.amount", a.amount, Set(FieldType.Number)),
      under("bindings")(asset),
      ref("bindings.datetime", a.datetime, Set(FieldType.DateTime))
    )((acc, amount, as, datetime) => (acc, amount, as, datetime))
    val tail = Validation.validateWith(
      optRef("bindings.description", a.description, Set(FieldType.Text)),
      under("bindings")(counterpart),
      fees,
      tags
    )((d, c, f, t) => (d, c, f, t))

    Validation.validateWith(head, tail) { case ((acc, amount, as, datetime), (d, c, f, t)) =>
      Bindings(acc, amount, as, datetime, d, c, f, t)
    }
  }

  val mapper: Validator[MapperBody, MapperData] =
    Validator(
      docs("name", MapperName.constraint.rules) ++ docs("format", MapperFormat.constraint.rules) ++ extractDocs ++ bindingsDocs,
      b =>
        Validation.validateWith(
          via("name", MapperName.constraint, b.name),
          via("format", MapperFormat.constraint, b.format),
          extractOf(b),
          bindingsOf(b)
        )(MapperData(_, _, _, _))
    )

  val preview: Validator[PreviewBody, PreviewRequest] =
    Validator(
      mapper.fields.map(v => v.copy(field = s"mapper.${v.field}")) ++ List(FieldViolation("sample", Rule.MaxLength(MapperPreview.MaxSampleBytes))),
      p =>
        Validation.validateWith(
          under("mapper")(mapper.run(p.mapper)),
          if (p.sample.getBytes(StandardCharsets.UTF_8).length > MapperPreview.MaxSampleBytes)
            fail("sample", Rule.MaxLength(MapperPreview.MaxSampleBytes))
          else Validation.succeed(p.sample)
        )(PreviewRequest(_, _))
    )
}
