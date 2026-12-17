#!/usr/bin/env bash
# Test the Accela Construct API for Clark County (agency CLARKCO) with your own free developer app.
# You type the app ID and app secret; they are never saved or printed. Read only: a handful of searches,
# one at a time, 5 s apart. Prints only status codes, counts and which fields are present.
set -uo pipefail
A=https://apis.accela.com
OUT="$HOME/oracle-runtime/logs/clark-accela-api-test-$(date +%Y%m%dT%H%M%S)"; mkdir -p "$OUT"
read -r -p "Accela app ID: " APPID
read -r -s -p "Accela app secret: " SECRET; echo
H=(-H "x-accela-appid: $APPID" -H "x-accela-appsecret: $SECRET" -H "x-accela-agency: CLARKCO"
   -H "x-accela-environment: PROD" -H 'content-type: application/json' -H 'accept: application/json')
summ() { jq -c '{status: (.status // null), code: (.code // null), message: ((.message // "")[0:200]),
  results: ((.result // []) | length), hasmore: (.page.hasmore // null), total: (.page.total // null),
  fields: (((.result // [])[0] // {}) | keys), address: ((((.result // [])[0] // {}).addresses // []) | length > 0)}' "$1" 2>/dev/null || head -c 300 "$1"; echo; }
call() { # name method url [body]
  local f="$OUT/$1.json"; shift
  local code; code=$(curl -sS -o "$f" -w '%{http_code}' -X "$1" "${H[@]}" "$2" ${3:+--data "$3"})
  echo "== $(basename "$f" .json): HTTP $code"; summ "$f"; sleep 5
}
call 1-agency       GET  "$A/v4/agencies/CLARKCO"
call 2-search-25    POST "$A/v4/search/records?limit=25&offset=0" '{"openedDateFrom":"2026-11-02","openedDateTo":"2026-11-02"}'
call 3-search-1000  POST "$A/v4/search/records?limit=1000&offset=0&expand=addresses" '{"openedDateFrom":"2026-11-02","openedDateTo":"2026-11-02"}'
call 4-search-month POST "$A/v4/search/records?limit=1000&offset=0&expand=addresses" '{"openedDateFrom":"2026-10-01","openedDateTo":"2026-10-31"}'
call 5-old-day      POST "$A/v4/search/records?limit=1000&offset=0&expand=addresses" '{"openedDateFrom":"2005-06-01","openedDateTo":"2005-06-01"}'
echo "Raw answers (contain public permit data only) in $OUT"
