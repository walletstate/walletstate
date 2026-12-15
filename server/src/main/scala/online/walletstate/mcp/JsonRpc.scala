package online.walletstate.mcp

import zio.json.*
import zio.json.ast.Json

/** JSON-RPC 2.0 messages as MCP uses them: the codecs, nothing about MCP itself. */
object JsonRpc {

  val ParseError: Int     = -32700
  val InvalidRequest: Int = -32600
  val MethodNotFound: Int = -32601
  val InvalidParams: Int  = -32602

  /** A request has an id and is answered; a notification has none and is not. */
  enum Incoming {
    case Request(id: Json, method: String, params: Option[Json])
    case Notification(method: String, params: Option[Json])

    /** A response sent by the client to a server request; this server sends none, so there is nothing to do with it. */
    case ClientResponse
  }

  final case class Failure(id: Json, code: Int, message: String)

  /** The id a request may carry: a string or a number; `null` is not allowed. */
  private def idOf(obj: Json.Obj): Either[Failure, Option[Json]] =
    obj.get("id") match {
      case None                                   => Right(None)
      case Some(Json.Null)                        => Left(Failure(Json.Null, InvalidRequest, "The id must not be null"))
      case Some(id @ (_: Json.Str | _: Json.Num)) => Right(Some(id))
      case Some(_)                                => Left(Failure(Json.Null, InvalidRequest, "The id must be a string or a number"))
    }

  def parse(body: String): Either[Failure, Incoming] =
    body.fromJson[Json] match {
      case Left(_)              => Left(Failure(Json.Null, ParseError, "The body is not valid JSON"))
      case Right(_: Json.Arr)   => Left(Failure(Json.Null, InvalidRequest, "Batches are not supported"))
      case Right(obj: Json.Obj) => parseObject(obj)
      case Right(_)             => Left(Failure(Json.Null, InvalidRequest, "A message must be a JSON object"))
    }

  private def parseObject(obj: Json.Obj): Either[Failure, Incoming] =
    idOf(obj).flatMap { id =>
      val known = id.getOrElse(Json.Null)
      if (!obj.get("jsonrpc").contains(Json.Str("2.0"))) Left(Failure(known, InvalidRequest, "The message must have jsonrpc 2.0"))
      else
        obj.get("method") match {
          case Some(Json.Str(method)) =>
            val params = obj.get("params").filter(_ != Json.Null)
            if (params.exists(p => !p.isInstanceOf[Json.Obj] && !p.isInstanceOf[Json.Arr]))
              Left(Failure(known, InvalidRequest, "The params must be an object or an array"))
            else Right(id.fold[Incoming](Incoming.Notification(method, params))(Incoming.Request(_, method, params)))
          case None if obj.get("result").isDefined || obj.get("error").isDefined => Right(Incoming.ClientResponse)
          case _                                                                 => Left(Failure(known, InvalidRequest, "The message needs a method"))
        }
    }

  def result(id: Json, value: Json): Json =
    Json.Obj("jsonrpc" -> Json.Str("2.0"), "id" -> id, "result" -> value)

  def error(id: Json, code: Int, message: String): Json =
    Json.Obj("jsonrpc" -> Json.Str("2.0"), "id" -> id, "error" -> Json.Obj("code" -> Json.Num(code), "message" -> Json.Str(message)))
}
