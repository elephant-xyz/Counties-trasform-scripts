#!/bin/bash
# Upload of one county data group (archive + tables) to Filebase, the route that worked for Duval 3.8-7.5 GB archives:
#  a. single-file car as a plain object under a NEW name (an already published object is never touched)
#  b. the local car sent to import/... with import=car so Filebase imports and pins the root
#  c. pin/ls must list the archive root
#  d. elephant-cli upload of the tables dir (adds the Parquet parts; its final pin is expected to time out)
#  e. import-tables.mjs pins the tables root by S3 import=car, sent with the archive's blocks (ATLAS_TABLES_CAR=full)
#  f. pin/ls must list the tables root
# Never overwrites an object that is not this archive. Prints no credentials. Safe to run again: finished steps are skipped.
set -uo pipefail
W=${DUVAL_WORK_DIR:?set DUVAL_WORK_DIR}
J=${COUNTY_REPAIR_JOB_DIR:?set COUNTY_REPAIR_JOB_DIR}
set -a; . "${FILEBASE_ENV_FILE:?set FILEBASE_ENV_FILE}"; set +a  # Filebase keys and bucket, never committed
CLI=${ELEPHANT_CLI:-elephant-cli}
CAR=${CAR:?path to the group archive (.car)}
TABLES=${TABLES:?path to the exported tables directory}
ROOT=${ROOT:?archive root CID}
TROOT=${TROOT:?tables root CID}
GROUP=${GROUP:?data group, e.g. county or property_improvement}; PAGE=${PAGE:-FL/duval}; SLUG=$(echo $PAGE | tr / -)
KEY=$SLUG-$GROUP-$ROOT.car
IKEY=import/$SLUG-$GROUP-$ROOT.car
U=${UPLOAD_STATE_DIR:-$W/upload-$GROUP}; mkdir -p $U
SIZE=$(stat -f %z $CAR)
say() { echo "$(date -u +%T) $*"; }
meta() { aws s3api head-object --bucket $FILEBASE_BUCKET --key "$1" --output json 2>/dev/null | python3 -I -c "
import json,sys
try: d=json.load(sys.stdin)
except Exception: print('- - - - -'); sys.exit()
m={k.lower():v for k,v in (d.get('Metadata') or {}).items()}
print(d.get('ContentLength','-'), m.get('atlas-root','-'), m.get('import','-'), m.get('cid','-'), m.get('pinning-status','-'))"; }
pinned() { (cd $J && node --input-type=module -e "import { pinStatus } from './atlas-upstream/scripts/filebase.mjs'; console.log(JSON.stringify(await pinStatus(process.argv[1])))" $1 2>&1 | tail -1 | cut -c1-200); }
send() { # key, extra metadata
  for try in 1 2; do
    aws s3 cp $CAR s3://$FILEBASE_BUCKET/$1 --metadata $2 --content-type application/vnd.ipld.car --cli-read-timeout 0 --only-show-errors && return 0
    say "upload attempt $try of $1 failed"
  done; return 1; }

# a. plain single-file car
read s r i c p <<<"$(meta $KEY)"
if [ "$s" = "-" ]; then say "a. uploading $KEY ($SIZE bytes)"; send $KEY atlas-root=$ROOT || exit 50
elif [ "$s" = "$SIZE" ] && [ "$r" = "$ROOT" ]; then say "a. $KEY already holds this archive"
else say "COLLISION on $KEY (size $s root $r); stopping"; exit 51; fi
CID=-; for n in $(seq 1 60); do read s r i CID p <<<"$(meta $KEY)"; [ "$CID" != "-" ] && break; sleep 10; done
[ "$CID" != "-" ] || { say "no cid metadata on $KEY"; exit 52; }
say "a. file cid as Filebase returned it: $CID"; echo "$CID" > $U/carfile-cid.txt

# b. import copy, sent directly with import=car
read s r i c p <<<"$(meta $IKEY)"
if [ "$i" = car ] && [ "$c" = "$ROOT" ]; then say "b. $IKEY already imported for this root"
elif [ "$s" = "-" ] || { [ "$s" = "$SIZE" ] && [ "$r" = "$ROOT" ] && [ "$i" = "-" ]; }; then
  say "b. uploading local car to $IKEY with import=car"; send $IKEY import=car,atlas-root=$ROOT || exit 53
else say "COLLISION on $IKEY (size $s root $r import $i); stopping"; exit 54; fi

# c. archive root pinned
ok=0
for n in $(seq 1 120); do
  st=$(pinned $ROOT); read s r i c p <<<"$(meta $IKEY)"
  case "$st" in *'"pinned":true'*) say "c. pin/ls lists archive root $ROOT (import $i cid $c)"; echo "$st" > $U/pin-root.json; ok=1; break;; esac
  [ "$p" = failed ] && { say "Pinning-Status failed on $IKEY"; exit 55; }
  [ $((n % 6)) = 1 ] && say "   archive root not yet listed: $st (import $i cid $c pinning-status $p)"
  sleep 30
done
[ $ok = 1 ] || { say "archive root not pinned within 60 min"; exit 56; }
say "ARCHIVE DONE"

# d-f. tables
OUT=$U/upload-tables.json
case "$(pinned $TROOT)" in *'"pinned":true'*) say "tables root already pinned; nothing sent";;
*)
  say "d. elephant-cli upload tables (one attempt; a final 'fetch failed' is expected)"
  $CLI upload $TABLES --api https://rpc.filebase.io --gateway https://ipfs.filebase.io --timeout 1800 --output-json $OUT 2>&1 | grep -v "unknown format" | tail -4 | cut -c1-300
  case "$(pinned $TROOT)" in *'"pinned":true'*) say "tables root pinned by the cli";;
  *)
    say "e. import-tables.mjs (S3 import=car, with the archive's blocks)"
    [ -d $J/node_modules/@ipld/car ] || (cd $J && npm install --ignore-scripts --no-audit --no-fund 2>&1 | tail -2)
    (cd $J && IMPORT_COUNTY=$PAGE IMPORT_GROUP=$GROUP IMPORT_COUNTY_CAR=$CAR ATLAS_TABLES_CAR=full \
       ATLAS_PROGRESS_DIR=$U/upload-progress node import-tables.mjs $TABLES $ROOT $OUT 2>&1 | grep -v "uploaded [0-9]*/[0-9]* part" | cut -c1-300)
  ;; esac
;; esac
st=$(pinned $TROOT)
case "$st" in
  *'"pinned":true'*) say "f. pin/ls lists tables root $TROOT"; echo "$st" > $U/pin-tables.json; say "UPLOAD DONE"; exit 0;;
  *) say "tables root not pinned: $st"; exit 57;;
esac
