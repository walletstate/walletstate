package online.walletstate.testkit.probe

import online.walletstate.common.errors.*
import online.walletstate.common.http.ApiErrors.*
import online.walletstate.common.http.ApiLevel
import online.walletstate.common.http.ApiOperation.*
import online.walletstate.common.http.WalletStateEndpoints
import online.walletstate.auth.{AuthCookies, AuthToken}
import online.walletstate.common.ids.{IdCompanion, IdGenerator, UserId}
import online.walletstate.common.paging.{Cursor, CursorKey, Page, PageRequest}
import online.walletstate.common.validation.{Constraint, Validator}
import online.walletstate.common.values.{EnumCompanion, Tag, TagInput, Tags, ValueCompanion}
import zio.*
import zio.http.*
import zio.http.codec.HttpCodec
import zio.http.endpoint.Endpoint
import zio.schema.{DeriveSchema, Schema}

opaque type ProbeId = Long
object ProbeId extends IdCompanion[ProbeId]

final case class Probe(id: ProbeId, name: String)
object Probe {
  given Schema[Probe] = DeriveSchema.gen[Probe]
}

final case class CreateProbe(name: String)
object CreateProbe {
  given Schema[CreateProbe] = DeriveSchema.gen[CreateProbe]
}

opaque type ProbeCode = String
object ProbeCode extends ValueCompanion[String, ProbeCode](Constraint.text(maxLength = 12, pattern = Some("probeCode" -> "^[A-Z0-9]+$".r)))

enum ProbeKind {
  case Small, Large
}
object ProbeKind extends EnumCompanion[ProbeKind] {
  given Schema[ProbeKind] = DeriveSchema.gen[ProbeKind]
}

final case class ProbeItem(id: ProbeId, code: ProbeCode, kind: ProbeKind, tags: List[Tag], owner: Option[UserId])
object ProbeItem {
  given Schema[ProbeItem]       = DeriveSchema.gen[ProbeItem]
  given Schema[Page[ProbeItem]] = Page.schema[ProbeItem]("ProbePage")
}

final case class ProbeQuery(q: Option[String], kind: List[String], limit: Option[Int], cursor: Option[String])
object ProbeQuery {
  given Schema[ProbeQuery] = DeriveSchema.gen[ProbeQuery]
}

final case class LabelProbe(code: String, name: String, tags: List[TagInput])
object LabelProbe {
  given Schema[LabelProbe] = DeriveSchema.gen[LabelProbe]
}

final case class ProbeFilter(q: Option[String], kinds: List[ProbeKind], page: PageRequest[Long])
final case class ProbeLabel(code: ProbeCode, name: String, tags: Tags)

object ProbeValidation {
  given CursorKey[Long] = new CursorKey[Long] {
    def encode(key: Long): String         = key.toString
    def decode(raw: String): Option[Long] = raw.toLongOption
  }

  val list: Validator[ProbeQuery, ProbeFilter] = Validator(
    Validator.field("q", (in: ProbeQuery) => in.q, Constraint.optional(Constraint.text(maxLength = 32))),
    Validator.eachValue("kind", (in: ProbeQuery) => in.kind, ProbeKind.constraint),
    Validator.field("limit", (in: ProbeQuery) => in.limit, Constraint.optional(Constraint.range(1, 50))),
    Validator.field("cursor", (in: ProbeQuery) => in.cursor, Constraint.optional(Cursor.constraint[Long]))
  )((q, kinds, limit, cursor) => ProbeFilter(q, kinds, PageRequest(limit.getOrElse(20), cursor)))

  val label: Validator[LabelProbe, ProbeLabel] = Validator(
    Validator.field("code", (in: LabelProbe) => in.code, ProbeCode.constraint),
    Validator.field("name", (in: LabelProbe) => in.name, Constraint.text(minLength = 3, maxLength = 20)),
    Tags.validator[LabelProbe](_.tags)
  )(ProbeLabel.apply)
}

final case class ProbeNotFound(id: ProbeId) extends NotFound {
  def message: String = s"Probe ${id.toLong} not found"
}

final case class ProbeLocked() extends Forbidden {
  def message: String = "Probe is locked"
}

final case class ProbeOwnedByOther(owner: UserId) extends Forbidden {
  def message: String = s"Probe belongs to user ${owner.toLong}"
}

final case class ProbeUncategorized() extends AppError {
  def message: String = "no category"
}

object ProbeService {
  def get(id: ProbeId): IO[ProbeNotFound, Probe] =
    if (id.toLong % 2 == 0) ZIO.succeed(Probe(id, "even")) else ZIO.fail(ProbeNotFound(id))

  def remove(id: ProbeId): IO[ProbeNotFound | ProbeLocked | ProbeOwnedByOther, Unit] =
    id.toLong match {
      case 1 => ZIO.fail(ProbeLocked())
      case 2 => ZIO.fail(ProbeOwnedByOther(UserId.fromLong(7L)))
      case _ => ZIO.fail(ProbeNotFound(id))
    }

  def list(filter: ProbeFilter): UIO[Page[ProbeItem]] = {
    import ProbeValidation.given
    ZIO.succeed(Page.of(List.empty[ProbeItem], filter.page)(_.id.toLong))
  }

  def label(id: ProbeId, label: ProbeLabel): IO[ProbeNotFound, ProbeItem] =
    if (id.toLong % 2 == 0)
      ZIO.succeed(ProbeItem(id, label.code, ProbeKind.Small, label.tags.toList, None))
    else ZIO.fail(ProbeNotFound(id))

  def session(proto: Option[String]): UIO[(Probe, Header.SetCookie)] =
    for {
      now <- Clock.instant
      token = AuthToken("probe-token", now.plusSeconds(60))
    } yield (Probe(ProbeId.fromLong(1L), "session"), AuthCookies.set(token, now, AuthCookies.isSecure(proto)))

  def create(data: CreateProbe): URIO[IdGenerator, Probe] =
    ZIO.serviceWithZIO[IdGenerator](_.next[ProbeId]).map(Probe(_, data.name))
}

object ProbeEndpoints extends WalletStateEndpoints {
  val get =
    Endpoint(RoutePattern.GET / "probe" / ProbeId.path("id"))
      .walletStateEndpoint("Probe")
      .out[Probe]
      .errors[ProbeNotFound]

  val remove =
    Endpoint(RoutePattern.DELETE / "probe" / ProbeId.path("id"))
      .walletStateEndpoint("Probe")
      .out[Unit](Status.NoContent)
      .errors[ProbeNotFound | ProbeLocked | ProbeOwnedByOther]

  val create =
    Endpoint(RoutePattern.POST / "probe")
      .walletStateEndpoint("Probe")
      .in[CreateProbe]
      .out[Probe](Status.Created)

  val list =
    Endpoint(RoutePattern.GET / "probe")
      .walletStateEndpoint("Probe")
      .query(HttpCodec.query[ProbeQuery])
      .out[Page[ProbeItem]]
      .validates(ProbeValidation.list)

  val label =
    Endpoint(RoutePattern.PUT / "probe" / ProbeId.path("id") / "label")
      .walletStateEndpoint("Probe")
      .in[LabelProbe]
      .out[ProbeItem]
      .errors[ProbeNotFound]
      .validates(ProbeValidation.label)

  val session =
    Endpoint(RoutePattern.POST / "probe" / "session")
      .walletStateEndpoint("Probe")
      .out[Probe]
      .setsAuthCookie

  val endpoints = List(
    get.operation("getProbe", ApiLevel.Wallet),
    remove.operation("removeProbe", ApiLevel.Wallet),
    create.operation("createProbe", ApiLevel.Wallet),
    list.operation("listProbes", ApiLevel.Wallet),
    label.operation("labelProbe", ApiLevel.Wallet),
    session.operation("startProbeSession", ApiLevel.Wallet)
  )

  val routes: Routes[IdGenerator, Nothing] = Routes(
    get.implement(ProbeService.get),
    remove.implement(ProbeService.remove),
    create.implement(ProbeService.create),
    list.implement(query => ProbeValidation.list.validate(query).flatMap(ProbeService.list)),
    label.implement((id, body) => ProbeValidation.label.validate(body).flatMap(ProbeService.label(id, _))),
    session.implement(ProbeService.session)
  )
}
