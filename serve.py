#!/usr/bin/env python3
"""Local static file server for Whoop Sim with Cache-Control: no-store on every response."""

import argparse
import functools
import http.server
import mimetypes
import os
import signal
import sys


MIME_OVERRIDES = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".wasm": "application/wasm",
    ".md": "text/markdown; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
}


class NoCacheStaticHandler(http.server.SimpleHTTPRequestHandler):
    """Serves static files from the repo root while preventing stale browser caching."""

    def guess_type(self, path):
        _, ext = os.path.splitext(path)
        override = MIME_OVERRIDES.get(ext.lower())
        if override:
            return override
        ctype, _ = mimetypes.guess_type(path)
        return ctype or "application/octet-stream"

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("Connection", "close")
        super().end_headers()

    def log_message(self, format_str, *args):
        # Quiet by default unless WHOOP_SIM_VERBOSE=1 is set
        if os.environ.get("WHOOP_SIM_VERBOSE") == "1":
            super().log_message(format_str, *args)


class ReusableThreadingHTTPServer(http.server.ThreadingHTTPServer):
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 128


def main():
    parser = argparse.ArgumentParser(description="Serve Whoop Sim locally with no-store caching.")
    parser.add_argument("port", nargs="?", type=int, default=4173, help="TCP port to bind (default: 4173)")
    parser.add_argument("--bind", default="127.0.0.1", help="Address to bind (default: 127.0.0.1)")
    parser.add_argument(
        "--directory",
        default=os.path.dirname(os.path.abspath(__file__)),
        help="Root directory to serve (default: script directory)",
    )
    args = parser.parse_args()

    handler = functools.partial(NoCacheStaticHandler, directory=args.directory)
    server = ReusableThreadingHTTPServer((args.bind, args.port), handler)

    def handle_signal(_signum, _frame):
        sys.exit(0)

    signal.signal(signal.SIGTERM, handle_signal)
    signal.signal(signal.SIGINT, handle_signal)

    try:
        server.serve_forever()
    except (KeyboardInterrupt, SystemExit):
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
