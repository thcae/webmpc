#!/bin/bash
# WebMPC: open the console window and run the server there.
# Usage: ./run.sh [defaultPort] [udpPort]
# Defaults: 8080 / 12345
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
DEFAULT_PORT="${1:-8080}"
UDP_PORT="${2:-12345}"
CONSOLE="/tmp/opencode/webmpc-run.sh"

cat > "$CONSOLE" <<'INNER'
#!/bin/bash
ROOT="/home/thomas/Schreibtisch/webmpc"
JAR="$ROOT/server/target/webmpc-server-1.0.0.jar"
DEFAULT_PORT="__DEFAULT_PORT__"
UDP_PORT="__UDP_PORT__"

cd "$ROOT"

# ---------- build ----------
# 1. Build only if the jar is missing (shows progress in the console).
if [ -f "$JAR" ]; then
  echo "== Jar already built: $JAR =="
else
  echo "== Building WebMPC server (Maven) ... =="
  cd "$ROOT/server"
  /tmp/opencode/maven/apache-maven-3.9.9/bin/mvn package 2>&1
  cd "$ROOT"
  if [ -f "$JAR" ]; then
    echo "== Build complete: $JAR =="
  else
    echo "== Build FAILED (jar missing) ==" >&2
    exit 1
  fi
fi

# ---------- scan ports for a running WebMPC server ----------
echo "== Scanning ports $DEFAULT_PORT..$((DEFAULT_PORT+19)) for a running WebMPC server ... =="
running_port=""
running_pid=""
for p in $(seq "$DEFAULT_PORT" "$((DEFAULT_PORT+19))"); do
  echo "   port $p: checking..."
  if curl -sf -m 2 "http://127.0.0.1:$p/api/state?roomId=co-op-room" >/dev/null 2>&1; then
    running_port="$p"
    running_pid=$(pgrep -f "webmpc-server-1.0.0.jar" | head -n 1)
    echo "   port $p: found a WebMPC server (pid $running_pid)"
    break
  fi
done

if [ -n "$running_port" ]; then
  echo ""
  echo "Found a running WebMPC server on port $running_port (pid $running_pid)."
  echo ""
  read -r -p "Close that server and take its place on port $running_port? [y/N]: " ans
  if [ "$ans" = "y" ] || [ "$ans" = "Y" ]; then
    echo "Closing server (pid $running_pid)..."
    kill "$running_pid" 2>/dev/null
    for i in 1 2 3 4 5; do
      sleep 1
      if ! kill -0 "$running_pid" 2>/dev/null; then break; fi
    done
    if kill -0 "$running_pid" 2>/dev/null; then
      echo "Server did not stop — force-killing (SIGKILL)..."
      kill -9 "$running_pid" 2>/dev/null
      sleep 1
    fi
    echo "Starting WebMPC server on 0.0.0.0:$running_port (UDP $UDP_PORT) ..."
    cd "$ROOT"
    java -Dwebmpc.port="$running_port" -Dwebmpc.udp="$UDP_PORT" -jar "$JAR"
    echo "Server stopped on port $running_port."
  else
    echo "Left the running server alone — exiting."
    exit 0
  fi
  exit 0
fi

# ---------- no running server: find the next free port ----------
echo "No running server found — checking ports $DEFAULT_PORT..$((DEFAULT_PORT+19)) for a free one..."
free_port=""
for p in $(seq "$DEFAULT_PORT" "$((DEFAULT_PORT+19))"); do
  echo "   port $p: testing..."
  if python3 - "$p" <<'PY'
import socket, sys
port = int(sys.argv[1])
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
try:
    s.bind(("0.0.0.0", port))
    s.close()
    sys.exit(0)
except OSError:
    s.close()
    sys.exit(1)
PY
  then
    free_port="$p"
    echo "   port $p: free"
    break
  else
    echo "   port $p: busy — skipping"
  fi
done

if [ -z "$free_port" ]; then
  echo "No free port found in the range $DEFAULT_PORT..$((DEFAULT_PORT+19))"
  exit 1
fi

echo ""
echo "Starting WebMPC server on 0.0.0.0:$free_port (UDP $UDP_PORT) ..."
cd "$ROOT"
java -Dwebmpc.port="$free_port" -Dwebmpc.udp="$UDP_PORT" -jar "$JAR"
echo "Server stopped on port $free_port."
INNER
sed -i 's/__DEFAULT_PORT__/'"$DEFAULT_PORT"'/' "$CONSOLE"
sed -i 's/__UDP_PORT__/'"$UDP_PORT"'/' "$CONSOLE"

echo "Opening console window..."
konsole -e /bin/bash "$CONSOLE"
