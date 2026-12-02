#!/bin/bash
# Download a published archive as one CAR from the Filebase gateway; retries until the file validates.
set -u
root=$1; out=$2
for i in 1 2 3 4 5; do
  t=$(date -u +%FT%TZ)
  code=$(curl -sS --max-time 14400 -H 'Accept: application/vnd.ipld.car' -o "$out.part" -w '%{http_code}' "https://ipfs.filebase.io/ipfs/$root?format=car")
  b=$(stat -f %z "$out.part" 2>/dev/null || echo 0)
  echo "{\"url\":\"https://ipfs.filebase.io/ipfs/$root?format=car\",\"fetched_at\":\"$t\",\"http_status\":$code,\"bytes\":$b,\"attempt\":$i}" >> published/car/receipts.jsonl
  if [ "$code" = 200 ]; then
    mv "$out.part" "$out"
    if ${DALLAS_WORKDIR:?set DALLAS_WORKDIR}/elephant-cli-2/elephant-cli --json validate "$out" --output-csv "$out.validate.csv" > "$out.validate.json" 2>"$out.validate.err"; then
      echo "ok $out $b"; exit 0
    fi
    mv "$out" "$out.bad.$i"
  fi
  echo "attempt $i failed code=$code bytes=$b"; sleep 30
done
exit 1
