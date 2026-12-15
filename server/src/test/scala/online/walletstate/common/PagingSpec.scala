package online.walletstate.common

import online.walletstate.common.paging.*
import zio.test.*

object PagingSpec extends ZIOSpecDefault {

  given CursorKey[Int] = new CursorKey[Int] {
    def encode(key: Int): String         = key.toString
    def decode(raw: String): Option[Int] = raw.toIntOption
  }

  // What a query does: rows past the cursor's key in its direction, at most limit + 1.
  private def read(all: List[Int], request: PageRequest[Int]): List[Int] =
    request.cursor match {
      case None                                  => all.take(request.limit + 1)
      case Some(Cursor(key, Direction.Forward))  => all.filter(_ > key).take(request.limit + 1)
      case Some(Cursor(key, Direction.Backward)) => all.filter(_ < key).reverse.take(request.limit + 1)
    }

  private def page(all: List[Int], limit: Int, token: Option[String]): Page[Int] = {
    val request = PageRequest(limit, token.flatMap(Cursor.decode[Int](_)))
    Page.of(read(all, request), request)(identity)
  }

  def spec = suite("Two-way keyset paging")(
    test("the first page has no prev and a next when more rows exist") {
      val p = page((1 to 10).toList, 4, None)
      assertTrue(p.items == List(1, 2, 3, 4), p.prev.isEmpty, p.next.flatMap(Cursor.decode[Int](_)).contains(Cursor(4, Direction.Forward)))
    },
    test("a forward page with a cursor has a prev at its first item; the last page has no next") {
      val first = page((1 to 10).toList, 4, None)
      val last  = page((1 to 10).toList, 4, page((1 to 10).toList, 4, first.next).next)
      assertTrue(
        last.items == List(9, 10),
        last.next.isEmpty,
        last.prev.flatMap(Cursor.decode[Int](_)).contains(Cursor(9, Direction.Backward))
      )
    },
    test("a backward page lists ascending, has a next at its last item and a prev only when more rows exist") {
      val all = (1 to 10).toList
      val p   = page(all, 3, Some(Cursor.encode(Cursor(9, Direction.Backward))))
      val end = page(all, 3, Some(Cursor.encode(Cursor(3, Direction.Backward))))
      assertTrue(
        p.items == List(6, 7, 8),
        p.next.flatMap(Cursor.decode[Int](_)).contains(Cursor(8, Direction.Forward)),
        p.prev.flatMap(Cursor.decode[Int](_)).contains(Cursor(6, Direction.Backward)),
        end.items == List(1, 2),
        end.prev.isEmpty,
        end.next.isDefined
      )
    },
    test("empty pages have no cursors") {
      val all = List(1, 2, 3)
      assertTrue(
        page(Nil, 5, None) == Page(Nil, None, None),
        page(all, 5, Some(Cursor.encode(Cursor(3, Direction.Forward)))) == Page(Nil, None, None),
        page(all, 5, Some(Cursor.encode(Cursor(1, Direction.Backward)))) == Page(Nil, None, None)
      )
    },
    test("a cursor token is opaque, URL-safe and rejects garbage") {
      val token = Cursor.encode(Cursor(42, Direction.Backward))
      assertTrue(
        token.matches("[A-Za-z0-9_-]+"),
        Cursor.decode[Int](token).contains(Cursor(42, Direction.Backward)),
        Cursor.decode[Int]("%%%").isEmpty,
        Cursor.decode[Int]("").isEmpty,
        Cursor.constraint[Int].validate("%%%").toOption.isEmpty,
        Cursor.constraint[Int].validate(token).toOption.isDefined
      )
    },
    test("walking forward and back returns the same pages") {
      check(Gen.int(0, 60), Gen.int(1, 10)) { (n, limit) =>
        val all = (1 to n).toList

        def forward(token: Option[String], acc: List[Page[Int]]): List[Page[Int]] = {
          val p = page(all, limit, token)
          if (p.next.isEmpty) acc :+ p else forward(p.next, acc :+ p)
        }

        def backward(p: Page[Int], acc: List[Page[Int]]): List[Page[Int]] =
          p.prev match {
            case None    => acc :+ p
            case Some(t) => backward(page(all, limit, Some(t)), acc :+ p)
          }

        val pages = forward(None, Nil)
        assertTrue(
          pages.flatMap(_.items) == all,
          pages.head.prev.isEmpty,
          backward(pages.last, Nil).reverse == pages
        )
      }
    }
  )
}
