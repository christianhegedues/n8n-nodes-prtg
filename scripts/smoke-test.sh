#!/usr/bin/env bash
# Read-only checks of the PRTG API v2 assumptions this package relies on.
#
# Usage:
#   export PRTG_URL=https://prtg.example.com:1616
#   read -rs PRTG_API_KEY && export PRTG_API_KEY
#   PRTG_INSECURE=1 ./scripts/smoke-test.sh   # PRTG_INSECURE=1 for self-signed certificates
#
# Instead of PRTG_API_KEY you can set PRTG_API_KEY_FILE to a file that contains only the key.
set -uo pipefail

: "${PRTG_URL:?Set PRTG_URL, e.g. https://prtg.example.com:1616}"
if [[ -z "${PRTG_API_KEY:-}" && -n "${PRTG_API_KEY_FILE:-}" ]]; then
	PRTG_API_KEY="$(tr -d '[:space:]' <"$PRTG_API_KEY_FILE")"
fi
: "${PRTG_API_KEY:?Set PRTG_API_KEY or PRTG_API_KEY_FILE}"

BASE="${PRTG_URL%/}/api/v2"
CURL_OPTS=(-sS)
[[ "${PRTG_INSECURE:-0}" == "1" ]] && CURL_OPTS+=(-k)
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
# Keep the API key out of the process list.
printf 'Authorization: Bearer %s\n' "$PRTG_API_KEY" >"$TMP/auth"
chmod 600 "$TMP/auth"

PASS=0
FAIL=0

# request <path> [filter] → writes body to $TMP/body, headers to $TMP/headers, prints the status code
request() {
	local args=("${CURL_OPTS[@]}" -H "@$TMP/auth" -D "$TMP/headers" -o "$TMP/body" -w '%{http_code}' -G "$BASE$1")
	[[ $# -ge 2 ]] && args+=(--data-urlencode "filter=$2")
	[[ $# -ge 3 ]] && args+=(--data-urlencode "limit=$3")
	curl "${args[@]}"
}

json() { python3 -I -c "import json,sys; d=json.load(open('$TMP/body')); $1"; }

total_count() { grep -i '^x-total-count:' "$TMP/headers" | tr -d '\r' | awk '{print $2}'; }

check() {
	local name="$1" expected="$2" actual="$3" detail="${4:-}"
	if [[ "$actual" == "$expected" ]]; then
		PASS=$((PASS + 1)); printf '  ✅ %-48s %s\n' "$name" "$detail"
	else
		FAIL=$((FAIL + 1)); printf '  ❌ %-48s HTTP %s %s\n' "$name" "$actual" "$(head -c 300 "$TMP/body")"
	fi
}

echo "PRTG API v2 smoke test against $BASE"
echo

echo "Authentication"
code=$(request /version)
check "GET /version" 200 "$code" "$( [[ $code == 200 ]] && json 'print(d)' )"
if [[ "$code" != 200 ]]; then echo "Stopping: authentication failed."; exit 1; fi

echo "Sensor status summary"
code=$(request /sensor-status-summary)
check "GET /sensor-status-summary" 200 "$code"

echo "Sensors"
code=$(request /experimental/sensors "" 1)
check "GET /experimental/sensors?limit=1" 200 "$code" "total: $(total_count)"
SENSOR_ID=$(json 'print(d[0]["id"] if d else "")')
SENSOR_TAG=$(json 'print((d[0].get("basic",{}).get("tags") or [""])[0] if d else "")')
echo "     sensor fields: $(json 'print(sorted(d[0].keys()) if d else "-")')"

code=$(request /experimental/sensors 'status = down or status = partialdown' 1)
check "filter: status = down or status = partialdown" 200 "$code" "matches: $(total_count)"

code=$(request /experimental/sensors 'status = warning' 1)
check "filter: status = warning" 200 "$code" "matches: $(total_count)"

code=$(request /experimental/sensors '(status = down or status = partialdown) and (parentid = "1")' 1)
check "filter: (…) and (parentid = …)" 200 "$code" "matches: $(total_count)"

if [[ -n "$SENSOR_TAG" ]]; then
	code=$(request /experimental/sensors "basic.tags contains \"$SENSOR_TAG\"" 1)
	check "filter: basic.tags contains \"$SENSOR_TAG\"" 200 "$code" "matches: $(total_count)"
	if [[ "$(total_count)" == "0" ]]; then
		FAIL=$((FAIL + 1)); echo "  ❌ basic.tags contains found no sensor although the first sensor has that tag"
	fi
else
	echo "  ⏭  filter: basic.tags contains (first sensor has no tags)"
fi

code=$(request /experimental/sensors 'basic.tags contains "C:\\x"' 1)
check 'filter: escaped backslash ("C:\\x")' 200 "$code" "matches: $(total_count)"

if [[ -n "$SENSOR_ID" ]]; then
	code=$(request "/sensors/$SENSOR_ID")
	check "GET /sensors/$SENSOR_ID" 200 "$code"
	code=$(request "/sensors/$SENSOR_ID/data")
	check "GET /sensors/$SENSOR_ID/data" 200 "$code" "channels: $(json 'print(len(d))')"
fi

echo "Devices"
code=$(request /experimental/devices "" 1)
check "GET /experimental/devices?limit=1" 200 "$code" "total: $(total_count)"
DEVICE_ID=$(json 'print(d[0]["id"] if d else "")')
echo "     device fields: $(json 'print(sorted(d[0].keys()) if d else "-")')"
echo "     basic.host:    $(json 'print(d[0].get("basic",{}).get("host","<missing>") if d else "-")')"

if [[ -n "$DEVICE_ID" ]]; then
	code=$(request "/devices/$DEVICE_ID")
	check "GET /devices/$DEVICE_ID" 200 "$code"
	code=$(request /experimental/sensors "parentid = \"$DEVICE_ID\"" 1)
	check "filter: parentid = \"$DEVICE_ID\"" 200 "$code" "sensors on device: $(total_count)"
fi

echo
echo "Passed: $PASS, failed: $FAIL"
[[ $FAIL -eq 0 ]]
