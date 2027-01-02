#!/usr/bin/env bash
# Builds the site twice (human check off and on), starts the fake servers and runs every browser test.
# Needs: Node, Python 3 with Playwright (pip install playwright && playwright install chromium).
# Set CHROME to a browser binary to use that instead of Playwright's own. Set SKIP_BUILD=1 to reuse the last builds.
set -u
T="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(cd "$T/../.." && pwd)"; PY="${PYTHON:-python3}"
W="$T/.build-b"  # the second build lives inside the repo, so it finds node_modules by looking upwards
export NO_PROXY=localhost,127.0.0.1 no_proxy=localhost,127.0.0.1
NEXT="node $ROOT/node_modules/next/dist/bin/next"
PIDS=()
stop() { [ ${#PIDS[@]} -gt 0 ] && kill "${PIDS[@]}" 2>/dev/null; PIDS=(); sleep 1; }
trap stop EXIT
wait_for() { for _ in $(seq 60); do (echo > "/dev/tcp/127.0.0.1/$1") 2>/dev/null && return 0; sleep 0.5; done; echo "nothing answered on port $1"; exit 1; }

if [ -z "${SKIP_BUILD:-}" ]; then
  echo "Building (human check off)…"
  (cd "$ROOT" && env -u NEXT_PUBLIC_TURNSTILE_SITE_KEY $NEXT build >"$T/.build-a.log" 2>&1) || { tail -20 "$T/.build-a.log"; exit 1; }
  echo "Building a copy (human check on)…"
  rm -rf "$W"; mkdir -p "$W"; rm -f "$T"/.out.*
  (cd "$ROOT" && cp -r app components lib public proxy.ts next.config.mjs package.json tsconfig.json next-env.d.ts "$W/")
  (cd "$W" && NEXT_PUBLIC_TURNSTILE_SITE_KEY=1x00000000000000000000AA $NEXT build >"$T/.build-b.log" 2>&1) || { tail -20 "$T/.build-b.log"; exit 1; }
fi

# stub-cloudflare.js stands in for Cloudflare's answer and for a public website. It is loaded into the test servers only.
# Login checks refuse private addresses. The fake IPTV server is one, so the test servers are told that "localhost" is allowed.
# The first server has no human check on purpose, which a production build only accepts with SKIP_HUMAN_VERIFICATION=1.
start() { # $1 = fake IPTV server to use
  node "$T/$1" & PIDS+=($!)
  (cd "$ROOT" && NODE_OPTIONS="--require $T/stub-cloudflare.js" CHECK_ALLOW_PRIVATE_HOSTS=localhost,alt.test SKIP_HUMAN_VERIFICATION=1 exec $NEXT start -p 3201 >"$T/.server-a.log" 2>&1) & PIDS+=($!)
  (cd "$W" && NODE_OPTIONS="--require $T/stub-cloudflare.js" CHECK_ALLOW_PRIVATE_HOSTS=localhost HUMAN_COOKIE_SECRET=test-secret TRUSTED_IPS="192.0.2.44, 2001:db8:77:1::5" TURNSTILE_SECRET_KEY=x TURNSTILE_ALLOWED_HOSTNAMES=localhost exec $NEXT start -p 3202 >"$T/.server-b.log" 2>&1) & PIDS+=($!)
  # A live site that has lost its secret: no secret, and nothing that says the human check is off on purpose.
  (cd "$ROOT" && CHECK_ALLOW_PRIVATE_HOSTS=localhost exec $NEXT start -p 3203 >"$T/.server-c.log" 2>&1) & PIDS+=($!)
  wait_for 4001; wait_for 3201; wait_for 3202; wait_for 3203
}
run() { # $1 = test file, then its groups, run side by side
  local f=$1 tests=(); shift
  for g in "$@"; do (cd "$T" && exec $PY "$f" "$g" >".out.$g" 2>&1) & tests+=($!); done
  wait "${tests[@]}"
  for g in "$@"; do cat "$T/.out.$g"; done
}

start mock-basic.js; run test_basics.py single bulk other human; run test_import.py reading checking keeping moving; run test_codes.py decoding grabbing; run test_retry.py picking again; stop
start mock-edge.js;  run test_edges.py forms security bots fixes; stop

PASS=$(cat "$T"/.out.* | grep -c '^PASS'); FAIL=$(cat "$T"/.out.* | grep -c '^FAIL\|^Traceback')
echo; echo "$PASS passed, $FAIL failed or errored"
[ "$FAIL" -eq 0 ] && [ "$PASS" -gt 0 ]
