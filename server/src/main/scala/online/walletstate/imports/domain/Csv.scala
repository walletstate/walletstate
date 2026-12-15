package online.walletstate.imports.domain

import scala.collection.mutable

/**
 * A small RFC 4180 reader: quoted fields, doubled quotes inside them, `\r\n`, `\n` or `\r` line ends; empty and whitespace-only lines are skipped.
 */
object Csv {

  private val ByteOrderMark = "﻿"

  /**
   * The records of `text` after its first `skipLines` physical lines (empty ones count), each a list of fields; a quoted field keeps its line breaks.
   * A leading byte order mark is dropped. An unclosed quote is an error with its reason.
   */
  def read(text: String, delimiter: Char, skipLines: Int = 0): Either[String, List[List[String]]] = {
    val input   = skip(if (text.startsWith(ByteOrderMark)) text.drop(1) else text, skipLines)
    val records = List.newBuilder[List[String]]
    val fields  = mutable.ListBuffer.empty[String]
    val field   = new java.lang.StringBuilder
    var quoted  = false
    var touched = false // the current record has a quote, a delimiter or a non-blank character, so a blank line is not a record

    def endField(): Unit = {
      fields += field.toString
      field.setLength(0)
    }

    def endRecord(): Unit = {
      if (touched) {
        endField()
        records += fields.toList
      }
      fields.clear()
      field.setLength(0)
      touched = false
    }

    var i = 0
    while (i < input.length) {
      val c = input.charAt(i)
      if (quoted) {
        if (c == '"') {
          if (i + 1 < input.length && input.charAt(i + 1) == '"') {
            field.append('"')
            i += 1
          } else quoted = false
        } else field.append(c)
      } else if (c == '"' && field.length == 0) {
        quoted = true
        touched = true
      } else if (c == delimiter) {
        endField()
        touched = true
      } else if (c == '\r') {
        if (i + 1 < input.length && input.charAt(i + 1) == '\n') i += 1
        endRecord()
      } else if (c == '\n') endRecord()
      else {
        field.append(c)
        if (!Character.isWhitespace(c)) touched = true
      }
      i += 1
    }
    if (quoted) Left("A quoted value is not closed")
    else {
      endRecord()
      Right(records.result())
    }
  }

  // The text after its first `lines` physical lines: a line ends with `\r\n`, `\n` or `\r`.
  private def skip(text: String, lines: Int): String = {
    var i       = 0
    var skipped = 0
    while (skipped < lines && i < text.length) {
      val c = text.charAt(i)
      if (c == '\r' && i + 1 < text.length && text.charAt(i + 1) == '\n') i += 1
      if (c == '\r' || c == '\n') skipped += 1
      i += 1
    }
    text.substring(i)
  }

  /** The text of the records as `read` would parse it back: every field quoted when it needs it. */
  def write(records: List[List[String]], delimiter: Char): String = {
    def cell(s: String): String =
      if (s.exists(c => c == delimiter || c == '"' || c == '\n' || c == '\r')) "\"" + s.replace("\"", "\"\"") + "\"" else s
    records.map(_.map(cell).mkString(delimiter.toString)).mkString("\n")
  }
}
