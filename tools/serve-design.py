#!/usr/bin/env python3
"""Serves design/ for previews without browser caching, so CSS edits show up on reload."""
import functools
import http.server
import pathlib
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
ROOT = pathlib.Path(__file__).resolve().parent.parent / "design"


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


handler = functools.partial(NoCacheHandler, directory=str(ROOT))
http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()
