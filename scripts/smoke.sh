#!/usr/bin/env sh
set -eu
BASE="${SMOKE_BASE_URL:-http://127.0.0.1:3000}"
START=$(date +%s)
fail=0

check() {
  path="$1"
  expect="${2:-200}"
  code=$(curl -fsS -o /tmp/smoke_body.json -w "%{http_code}" "$BASE$path" || echo "000")
  if [ "$code" != "$expect" ]; then
    echo "FAIL $path => $code"
    fail=$((fail + 1))
  else
    echo "ok $path"
  fi
}

check /healthz 200
check /ready 200
# /metrics needs the server's METRICS_TOKEN in production. Without it here, the check only
# confirms that the endpoint answers: 200 where it is open, 401 where it is closed.
if [ -n "${METRICS_TOKEN:-}" ]; then
  code=$(curl -sS -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $METRICS_TOKEN" "$BASE/metrics" || echo "000")
  if [ "$code" != "200" ]; then echo "FAIL /metrics => $code"; fail=$((fail + 1)); else echo "ok /metrics"; fi
else
  code=$(curl -sS -o /dev/null -w "%{http_code}" "$BASE/metrics" || echo "000")
  if [ "$code" != "200" ] && [ "$code" != "401" ]; then echo "FAIL /metrics => $code"; fail=$((fail + 1)); else echo "ok /metrics ($code, no METRICS_TOKEN given)"; fi
fi
check /api/recharge/packages 200
check /api/companions/rankings?limit=3 200

END=$(date +%s)
DUR=$((END - START))
echo "smoke duration ${DUR}s"
if [ "$DUR" -gt 30 ]; then
  echo "WARN smoke exceeded 30s"
fi
exit "$fail"
