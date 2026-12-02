#!/bin/bash
# Wave-2 CLI upload (Kubo RPC on Filebase) of one input: car|tables. Credentials sourced, never printed.
set -u
set -a; . "${FILEBASE_ENV_FILE:?set FILEBASE_ENV_FILE}"; set +a
WD=${DALLAS_WORKDIR:?set DALLAS_WORKDIR}; E=$WD/elephant-cli-2/elephant-cli
cd $WD/out/wave2; U=upload; g=property_improvement; what=$1
if [ $what = car ]; then in=dallas-$g.car; else in=dallas-$g-tables; fi
out=$U/dallas-$g-$what-upload.json
echo "$(date -u +%FT%TZ) start $what"
$E --json upload $in --api https://rpc.filebase.io --timeout 3600 --output-json $out > $U/dallas-$g-$what-upload.stdout 2> $U/dallas-$g-$what-upload.err
rc=$?; echo "$(date -u +%FT%TZ) end $what exit=$rc"
n=$(cat $out $U/dallas-$g-$what-upload.stdout $U/dallas-$g-$what-upload.err 2>/dev/null | grep -c -F -e "$FILEBASE_SECRET_KEY" -e "$FILEBASE_ACCESS_KEY")
echo "secret-occurrences-in-outputs=$n"
