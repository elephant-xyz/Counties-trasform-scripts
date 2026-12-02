#!/bin/bash
# Stage-2 upload of one group (CAR then tables) to Filebase via Kubo RPC with CLI 2 build 94db3af.
# Credentials are sourced from a mode-0600 env file and never written anywhere.
set -u
g=$1
set -a; . "${FILEBASE_ENV_FILE:?set FILEBASE_ENV_FILE}"; set +a
WD=${DALLAS_WORKDIR:?set DALLAS_WORKDIR}
E=$WD/elephant-cli-2/elephant-cli
cd $WD/out/full
U=upload
ts() { date -u +%FT%TZ; }
for what in car tables; do
  if [ $what = car ]; then in=dallas-$g.car; else in=dallas-$g-tables; fi
  out=$U/dallas-$g-$what-upload.json
  if [ -s "$out" ] && python3 -c "import json,sys;d=json.load(open('$out'));sys.exit(0 if d.get('ok', True) and not d.get('error') else 1)" 2>/dev/null; then echo "$(ts) skip $g $what (done)"; continue; fi
  for attempt in 1 2 3; do
    echo "$(ts) start $g $what attempt $attempt"
    $E --json upload $in --api https://rpc.filebase.io --timeout 3600 --output-json $out > $U/dallas-$g-$what-upload.stdout 2> $U/dallas-$g-$what-upload.err
    rc=$?; echo "$(ts) end $g $what exit=$rc"
    # leak check: count (never print) occurrences of the secrets in what we wrote
    n=$(cat $out $U/dallas-$g-$what-upload.stdout $U/dallas-$g-$what-upload.err 2>/dev/null | grep -c -F -e "$FILEBASE_SECRET_KEY" -e "$FILEBASE_ACCESS_KEY")
    echo "secret-occurrences-in-outputs=$n"
    [ $rc = 0 ] && break
    tail -c 600 $U/dallas-$g-$what-upload.err
    sleep 60
  done
done
echo "$(ts) group $g finished"
