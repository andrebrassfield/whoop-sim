#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT="${PORT:-4173}"

# Pick the first open localhost port starting at PORT
PORT="$(python3 -c '
import socket, sys
start = int(sys.argv[1])
for p in range(start, start + 50):
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if s.connect_ex(("127.0.0.1", p)) != 0:
            print(p)
            sys.exit(0)
print(start)
' "$PORT")"

URL="http://127.0.0.1:${PORT}/"

cd "$SCRIPT_DIR"
python3 "$SCRIPT_DIR/serve.py" "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER_PID=$!

cleanup() {
  if kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

# Wait briefly for the local server to accept connections
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -fsS -o /dev/null "$URL" 2>/dev/null; then
    break
  fi
  sleep 0.1
done

echo "Whoop Sim serving at $URL (Ctrl-C to stop)"
if command -v open >/dev/null 2>&1; then
  open "$URL"
fi

wait "$SERVER_PID"
