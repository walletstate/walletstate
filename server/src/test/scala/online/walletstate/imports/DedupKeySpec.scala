package online.walletstate.imports

import online.walletstate.imports.domain.*
import online.walletstate.imports.domain.DedupKey.*
import online.walletstate.imports.service.PayloadExtraction
import zio.test.*

import java.time.ZoneId

object DedupKeySpec extends ZIOSpecDefault {

  private val Kyiv = ZoneId.of("Europe/Kyiv")

  private def fn(s: String): FieldName = FieldName.from(s).get

  private def field(name: String, source: String, tpe: FieldType, transform: Transform = Transform.Plain): Field =
    Field(fn(name), FieldSource.from(source).get, tpe, transform)

  private val extract = ExtractConfig(
    Some(ItemsPath.from("items").get),
    None,
    None,
    None,
    List(
      field("id", "id", FieldType.Text),
      field("amount", "amount", FieldType.Number, Transform.Plain.copy(scale = 2)),
      field("date", "date", FieldType.DateTime, Transform.Plain.copy(format = Some(DateFormat.from("dd.MM.yyyy HH:mm").get))),
      field("note", "note", FieldType.Text)
    )
  )

  private val payload = """{"items":[{"id":"Zx1","amount":-125050,"date":"10.12.2026 14:05","note":"Сільпо"}]}"""

  private def rowsOf(text: String): List[Row] = PayloadExtraction.rows(MapperFormat.Json, extract, text, Kyiv).toOption.get

  private val row = rowsOf(payload).head

  private def keyOf(key: DedupKey, r: Row = row, text: String = payload): Option[String] = DedupKey.of(key, r, text)

  def spec =
    suite("Dedup key")(
      test("key from one field is its text; a number is written in plain notation") {
        assertTrue(
          keyOf(FieldKey(fn("id"))).contains("Zx1"),
          keyOf(FieldKey(fn("amount"))).contains("-1250.50"),
          keyOf(FieldKey(fn("note"))).contains("Сільпо")
        )
      },
      test("key from a combination is the JSON array of the values in order, a date as an ISO instant") {
        assertTrue(
          keyOf(FieldsKey(List(fn("date"), fn("amount"), fn("note")))).contains("""["2026-12-10T12:05:00Z","-1250.50","Сільпо"]"""),
          keyOf(FieldsKey(List(fn("note"), fn("date")))).contains("""["Сільпо","2026-12-10T12:05:00Z"]""")
        )
      },
      test("an absent value of a combination is null, and a key with every field absent has none") {
        val bare = rowsOf("""{"items":[{"id":"Zx1","amount":-125050,"date":"10.12.2026 14:05"}]}""").head
        val none = rowsOf("""{"items":[{"id":"Zx1"}]}""").head
        assertTrue(
          keyOf(FieldsKey(List(fn("id"), fn("note"))), bare).contains("""["Zx1",null]"""),
          keyOf(FieldsKey(List(fn("note"), fn("amount"))), none).isEmpty,
          keyOf(FieldKey(fn("note")), bare).isEmpty
        )
      },
      test("quotes and control characters in a value are escaped") {
        val odd = rowsOf("""{"items":[{"id":"a\"b\\c\nd"}]}""").head
        assertTrue(keyOf(FieldsKey(List(fn("id"), fn("note"))), odd).contains("""["a\"b\\c\nd",null]"""))
      },
      test("a row hash is sha256 of the values and changes with any value") {
        val other = rowsOf(payload.replace("Zx1", "Zx2")).head
        val hash  = keyOf(RowHash).get
        assertTrue(
          hash.matches("^sha256:[0-9a-f]{64}$"),
          keyOf(RowHash, rowsOf(payload).head).contains(hash),
          !keyOf(RowHash, other).contains(hash)
        )
      },
      test("a row hash ignores the order of the fields") {
        val entries = row.values.toList
        check(Gen.fromIterable(entries.permutations.toList)) { shuffled =>
          assertTrue(keyOf(RowHash, Row(row.index, shuffled.toMap, row.problems)) == keyOf(RowHash))
        }
      },
      test("a payload hash keeps rows of one delivery apart, and the same payload gives the same keys again") {
        val two   = """{"items":[{"id":"Zx1"},{"id":"Zx1"}]}"""
        val rows  = rowsOf(two)
        val keys  = rows.map(keyOf(PayloadHash, _, two))
        val again = rowsOf(two).map(keyOf(PayloadHash, _, two))
        assertTrue(
          keys.flatten.distinct.size == 2,
          keys.forall(_.exists(_.matches("^sha256:[0-9a-f]{64}#[01]$"))),
          again == keys,
          rowsOf(payload).map(keyOf(PayloadHash, _, payload)) != keys.take(1)
        )
      },
      test("the fields a key reads") {
        assertTrue(
          FieldKey(fn("id")).fieldNames == List(fn("id")),
          FieldsKey(List(fn("id"), fn("date"))).fieldNames == List(fn("id"), fn("date")),
          RowHash.fieldNames.isEmpty,
          PayloadHash.fieldNames.isEmpty
        )
      }
    )
}
