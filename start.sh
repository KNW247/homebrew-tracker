#!/bin/sh
# Start Homebrew Tracker without Docker (macOS and Linux).
# Run it with:  sh start.sh      Stop it with Ctrl+C or by closing the window.
# The first run sets things up and takes a minute; later runs start in seconds.

# ---- Settings you can change ----------------------------------------------
APP_PORT="${APP_PORT:-9999}"        # the address will be http://localhost:9999
HOST="${HOST:-127.0.0.1}"           # 0.0.0.0 lets phones and other computers on your network connect
MAX_UPLOAD_MB="${MAX_UPLOAD_MB:-15}"
# TZ is read from this computer. To force one, e.g.: TZ="America/Chicago"
# ---------------------------------------------------------------------------

set -e
cd "$(dirname "$0")"

if [ -z "$TZ" ] && [ -L /etc/localtime ]; then
  TZ="$(readlink /etc/localtime | sed 's#.*zoneinfo/##')"
fi
export APP_PORT HOST MAX_UPLOAD_MB TZ

if [ ! -x .venv/bin/python ]; then
  PY="${PYTHON:-}"
  if [ -z "$PY" ]; then
    for candidate in python3 python; do
      if command -v "$candidate" >/dev/null 2>&1; then PY="$candidate"; break; fi
    done
  fi
  if [ -z "$PY" ] || ! "$PY" -c 'import sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then
    echo "Python 3.10 or newer is needed (3.12 or newer recommended)."
    echo "See \"Install without Docker\" in README.md for how to install it."
    exit 1
  fi
  echo "First run: setting up (this takes a minute)..."
  if ! "$PY" -m venv .venv; then
    rm -rf .venv
    echo "Could not create the Python environment."
    echo "On Debian or Ubuntu, run:  sudo apt install python3-venv   then try again."
    exit 1
  fi
fi

echo "Checking requirements..."
.venv/bin/python -m pip install --quiet --disable-pip-version-check -r requirements.txt

URL="http://localhost:$APP_PORT"
echo ""
echo "Homebrew Tracker is starting at $URL"
echo "Leave this window open while you use it. Press Ctrl+C to stop."
echo ""

# Open the browser a moment after the server starts.
( sleep 2
  if [ "$(uname)" = "Darwin" ]; then open "$URL"
  elif command -v xdg-open >/dev/null 2>&1; then xdg-open "$URL" >/dev/null 2>&1
  fi ) &

exec .venv/bin/python -m uvicorn app.main:app --host "$HOST" --port "$APP_PORT"
