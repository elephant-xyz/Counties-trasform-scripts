#!/usr/bin/env bash
# Cobb County GA (13067) Oracle run full-20261126: publish when ready.
#
# Run by cobb-publish-when-ready.timer every 15 min. Each tick is idempotent; marker files under
# runtime/data/publish/cobb/full-20261126/.publish-when-ready/ record each step that finished.
#
#   1. Not-ready path (no-op): qpublic still has work, the permit pass is still running.
#   2. Strict reconcile (+ --assemble county). Failed gates = hard stop, except permits_complete
#      while the permit pass is still active (that is "not ready yet").
#   3. Lexicon mode (live manifest; cached content-addressed schemas only from 04:00Z if the live
#      manifest still fails), then one restart of cobb-services so it loads the Filebase drop-in.
#   4. PublishGroup cobb-county-full-20261126 via Restate ingress: run/send, status, approve.
#   5. Upload: PublishGroup's own CLI upload; if stuck, Filebase S3 import=car outside it.
#   6. Gateway readback of both roots (block bytes hashed against the CID).
#   7. Optional `car` file (the CAR as one IPFS file) for the Atlas gate.
#   8. Atlas PR on elephant-xyz/atlas (branch publish/ga-cobb). Never merged here.
#   9. Coverage push + workflow dispatch.  10. Watch the `validate` check, then disable the timer.
#
# Hard stops (marker HARD_STOP, timer disabled): failed strict reconcile, CID/root mismatch,
# data validation error. Everything else is transient: logged, retried next tick.
# Credentials: only ever loaded inside subshells for aws/elephant-cli; never printed or logged.
set -uo pipefail
umask 022

# Settings (see cobb/README.md): ORACLE_RUNTIME_DIR, COBB_CODE_DIR, ATLAS_CLONE_DIR, FILEBASE_ENV_FILE,
# PUBLISH_APPROVER; optional NODE, NPM, ELEPHANT_CLI, COBB_SERVICES_DROPIN_DIR, COUNTY_COVERAGE_AUTOPUSH.
RT=${ORACLE_RUNTIME_DIR:?set ORACLE_RUNTIME_DIR}
CODE=${COBB_CODE_DIR:?set COBB_CODE_DIR to the cobb/ folder of Counties-trasform-scripts}
NODE=${NODE:-$(command -v node)}
NPM=${NPM:-$(command -v npm)}
CLI=${ELEPHANT_CLI:-$(command -v elephant-cli)}
CARTOOL="$NODE $CODE/pipeline/publish-tools/car-tool.mjs"

ADMIN=http://127.0.0.1:19070
INGRESS=http://127.0.0.1:18080
COUNTY=cobb JOB=full-20261126 GROUP=county ST=GA FIPS=13067
WF_KEY="$COUNTY-$GROUP-$JOB"
SEED_ROWS=266553
ATLAS=${ATLAS_CLONE_DIR:?set ATLAS_CLONE_DIR to a clone of elephant-xyz/atlas}
ATLAS_PAGE=$ATLAS/counties/GA/cobb.json
BRANCH=publish/ga-cobb
OUT=$RT/data/publish/$COUNTY/$JOB/$GROUP
CAR=$OUT/$COUNTY-$GROUP.car
SD=$RT/data/publish/$COUNTY/$JOB/.publish-when-ready
LOG=$RT/data/logs/publish-when-ready.log
SECRETS=${FILEBASE_ENV_FILE:?set FILEBASE_ENV_FILE to the file that exports the Filebase keys}
TIMER=cobb-publish-when-ready.timer
DROPIN_DIR=${COBB_SERVICES_DROPIN_DIR:-$HOME/.config/systemd/user/cobb-services.service.d}
APPROVER=${PUBLISH_APPROVER:?set PUBLISH_APPROVER to the person who authorized this publish}
GATEWAY=https://ipfs.filebase.io/ipfs
S3_ENDPOINT=https://s3.filebase.com
S3_PREFIX=cobb-ga/$JOB
LEXICON_MANIFEST=https://lexicon.elephant.xyz/api/manifest
OFFLINE_AFTER=$(date -u -d '2026-11-27T04:00:00Z' +%s)   # live lexicon until then
CARFILE_START_BEFORE=$(date -u -d '2026-11-27T04:00:00Z' +%s)
CARFILE_GIVE_UP=$(date -u -d '2026-11-27T04:50:00Z' +%s)
UPLOAD_STUCK_MIN=${UPLOAD_STUCK_MIN:-90}                  # CLI upload phase before S3 fallback
TICK_BUDGET_S=${TICK_BUDGET_S:-780}                       # poll this long per tick, then exit

mkdir -p "$SD" "$(dirname "$LOG")"
# Run from a private copy so editing this file never changes a tick that is already running.
if [[ -z ${PWR_COPY:-} ]]; then
  copy=$(mktemp "$SD/run.XXXXXX.sh"); cp "$0" "$copy"
  PWR_COPY=1 bash "$copy" "$@"; rc=$?; rm -f "$copy"; exit $rc
fi
now() { date -u +%s; }
ts() { date -u +%FT%TZ; }
# Redact the three secret values (read in-process, never echoed) and secret-shaped tokens.
redact() {
  perl -e '
    my %v; if (open my $f, "<", $ARGV[0]) { while (<$f>) { chomp; my ($k,$x)=split /=/,$_,2; $x//= ""; $x =~ s/^["\x27]|["\x27]$//g; $v{$x}=1 if length($x)>=8 } }
    shift @ARGV; while (my $l = <STDIN>) { for my $x (keys %v) { $l =~ s/\Q$x\E/***/g } $l =~ s/((?:secret|token|password|authorization|access[_-]?key)["\x27]?\s*[:=]\s*)(?:(?:Bearer|Basic)\s+)?\S+/$1***/gi; print $l }
  ' "$SECRETS"
}
log() { printf '%s %s\n' "$(ts)" "$*" | redact | tee -a "$LOG"; }
mark() { printf '%s\n' "${2:-$(ts)}" > "$SD/$1"; }
has() { [[ -s "$SD/$1" ]]; }
get() { cat "$SD/$1" 2>/dev/null; }
disable_timer() { systemctl --user disable --now "$TIMER" >/dev/null 2>&1 || true; }
hard_stop() {
  log "HARD STOP: $*"
  printf '%s %s\n' "$(ts)" "$*" | redact > "$SD/HARD_STOP"
  disable_timer
  exit 1
}
transient() { log "TRANSIENT: $*; retrying next tick"; exit 0; }

sql() {
  curl -sf -m 60 "$ADMIN/query" -H 'content-type: application/json' -H 'accept: application/json' \
    --data "$(jq -nc --arg q "$1" '{query: $q}')"
}
ingress() { # ingress <path> [json]
  local data=${2:-'{}'}
  curl -sf -m 120 -X POST "$INGRESS/$1" -H 'content-type: application/json' --data "$data"
}
pg_status() { ingress "PublishGroup/$WF_KEY/status"; }
pg_invocation() {
  sql "SELECT id, status, retry_count, last_failure, last_failure_related_command_name AS cmd FROM sys_invocation WHERE target_service_name='PublishGroup' AND target_service_key='$WF_KEY' AND target_handler_name='run' ORDER BY created_at DESC LIMIT 1" \
    | jq -c '.rows[0] // {}'
}

# Run a command with the Filebase credentials in its environment only (subshell).
with_filebase() {
  (
    set +x
    set -a; . "$SECRETS"; set +a
    export AWS_ACCESS_KEY_ID="$FILEBASE_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$FILEBASE_SECRET_KEY"
    export AWS_DEFAULT_REGION=us-east-1 AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
    export AWS_PAGER=""
    "$@"
  )
}
s3_head_cid() { # key -> prints x-amz-meta-cid (empty if missing)
  with_filebase bash -c 'aws --endpoint-url '"$S3_ENDPOINT"' s3api head-object --bucket "$FILEBASE_BUCKET" --key "$0" --query "Metadata" --output json 2>/dev/null' "$1" \
    | jq -r 'to_entries[]? | select(.key | ascii_downcase == "cid") | .value' 2>/dev/null || true
}
s3_put() { # file key car|plain [timeout-seconds]
  local file=$1 key=$2 mode=$3 limit=${4:-21600} meta=()
  [[ $mode == car ]] && meta=(--metadata import=car)
  with_filebase timeout "$limit" bash -c 'f=$0; k=$1; shift 1; aws --endpoint-url '"$S3_ENDPOINT"' s3 cp "$f" "s3://$FILEBASE_BUCKET/$k" --only-show-errors --content-type application/vnd.ipld.car "$@"' \
    "$file" "$key" "${meta[@]}" 2>&1 | redact | tail -5 >> "$LOG"
  return "${PIPESTATUS[0]}"
}

# Fetch the root block through the public gateway and check its bytes hash to the CID.
readback_block() { # cid -> 0 when verified
  local cid=$1 tmp
  tmp=$(mktemp)
  for attempt in 1 2 3 4 5 6; do
    if curl -sf -m 120 -H 'Accept: application/vnd.ipld.raw' -o "$tmp" "$GATEWAY/$cid?format=raw" && $CARTOOL block-ok "$cid" "$tmp"; then
      rm -f "$tmp"; return 0
    fi
    log "readback $cid attempt $attempt not served/verified yet"
    sleep $((attempt * 20))
  done
  rm -f "$tmp"; return 1
}

lexicon_live_ok() {
  local code
  for attempt in 1 2 3; do
    code=$(curl -s -o /dev/null -m 45 -w '%{http_code}' "$LEXICON_MANIFEST")
    [[ $code == 200 ]] && return 0
    log "lexicon manifest attempt $attempt: HTTP $code"
    sleep 15
  done
  return 1
}
set_lexicon_mode() { # live|offline ; writes the drop-in (restart applies it)
  local value=0; [[ $1 == offline ]] && value=1
  cat > "$DROPIN_DIR/25-publish-lexicon.conf" <<EOF
# Written by publish-when-ready.sh ($(ts)): lexicon mode for the PublishGroup run = $1.
# Overrides ELEPHANT_OFFLINE from runtime/.env (process environment wins over --env-file).
[Service]
Environment=ELEPHANT_OFFLINE=$value
EOF
  systemctl --user daemon-reload
  mark lexicon-mode "$1"
}
restart_services() {
  log "restarting cobb-services (qpublic drained) to load Filebase drop-in and lexicon mode $(get lexicon-mode)"
  systemctl --user restart cobb-services || transient "cobb-services restart failed"
  for _ in $(seq 1 60); do
    curl -sf --http2-prior-knowledge -m 5 -o /dev/null http://127.0.0.1:19080/health && break
    sleep 2
  done
  local pid n off
  pid=$(systemctl --user show -p MainPID --value cobb-services)
  n=$(tr '\0' '\n' < "/proc/$pid/environ" 2>/dev/null | grep -c '^FILEBASE_\(ACCESS_KEY\|SECRET_KEY\|BUCKET\)=')
  off=$(tr '\0' '\n' < "/proc/$pid/environ" 2>/dev/null | grep '^ELEPHANT_OFFLINE=' | cut -d= -f2)
  log "cobb-services pid $pid: Filebase vars present $n/3; ELEPHANT_OFFLINE=$off"
  [[ $n == 3 ]] || transient "cobb-services did not load the Filebase env file"
}

# ---------------------------------------------------------------------------- status line mode
status_line() {
  local st phase pr validate uploaded
  st=$(pg_status 2>/dev/null || echo '{}'); phase=$(jq -r '.phase // "unknown"' <<<"$st")
  uploaded=no; has uploaded && uploaded="yes ($(get upload-method))"
  pr=$(get pr-url); validate=$(get validate-status)
  log "STATUS 05:30Z uploaded=$uploaded pr=${pr:-none} validate=${validate:-pending/none} publishgroup_phase=$phase hard_stop=$(has HARD_STOP && head -c 300 "$SD/HARD_STOP" || echo no)"
}
if [[ ${1:-} == --status-line ]]; then status_line; exit 0; fi

# ---------------------------------------------------------------------------- main tick
exec 9>"$SD/lock"
flock -n 9 || { echo "$(ts) previous tick still running"; exit 0; }
[[ -f $SD/HARD_STOP ]] && { log "hard stop marker present ($(head -c 300 "$SD/HARD_STOP")); disabling timer"; disable_timer; exit 1; }
[[ -f $SD/DONE ]] && { log "DONE marker present; disabling timer"; disable_timer; exit 0; }
[[ -s $SECRETS ]] || transient "secrets file missing"
TICK_START=$(now)

# 1. Readiness ---------------------------------------------------------------------------------
if ! has reconciled; then
  q=$(sql "SELECT COALESCE(SUM(num_inbox),0) AS inbox, COALESCE(SUM(num_running),0) AS running FROM sys_vqueue_meta WHERE service_name='Parcel' AND scope='qpublic'") \
    || transient "restate query (qpublic) failed"
  inbox=$(jq -r '.rows[0].inbox' <<<"$q"); running=$(jq -r '.rows[0].running' <<<"$q")
  open=$(sql "SELECT count(*) AS n FROM sys_invocation WHERE target_service_name='Parcel' AND status != 'completed'" | jq -r '.rows[0].n // empty')
  if [[ $inbox != 0 || $running != 0 || $open != 0 ]]; then
    log "not ready: qpublic inbox=$inbox running=$running open_parcel_invocations=${open:-?}"; exit 0
  fi
  summary=$(ingress "CountyLedger/$COUNTY-$JOB/summary") || transient "ledger summary unavailable"
  read -r lr ld li lp lf < <(jq -r '.counts | "\(.ready) \(.dead) \(.invalid) \(.pending) \(.failed)"' <<<"$summary")
  log "appraisal drained: ledger ready=$lr dead=$ld invalid=$li pending=$lp failed=$lf (seed $SEED_ROWS)"
  pq=$(sql "SELECT COALESCE(SUM(num_inbox),0) AS inbox, COALESCE(SUM(num_running),0) AS running FROM sys_vqueue_meta WHERE service_name='PermitHarvest'") \
    || transient "restate query (permits) failed"
  pin=$(jq -r '.rows[0].inbox' <<<"$pq"); prun=$(jq -r '.rows[0].running' <<<"$pq")
  popen=$(sql "SELECT count(*) AS n FROM sys_invocation WHERE target_service_name='PermitHarvest' AND status != 'completed'" | jq -r '.rows[0].n // empty')
  ppaused=$(sql "SELECT count(*) AS n FROM sys_invocation WHERE target_service_name='PermitHarvest' AND status = 'paused'" | jq -r '.rows[0].n // 0')
  final_enqueue=no; [[ -s $RT/data/runs/$COUNTY/$JOB/permits-enqueue-final.txt ]] && final_enqueue=yes
  if [[ $pin != 0 || $prun != 0 || $popen != 0 || $final_enqueue != yes ]]; then
    log "waiting for permit pass: permits inbox=$pin running=$prun open=$popen paused=$ppaused final_enqueue=$final_enqueue"
    [[ $ppaused != 0 ]] && log "WARNING: $ppaused paused PermitHarvest invocation(s) need attention"
    (( $(now) > $(date -u -d '2026-11-27T04:00:00Z' +%s) )) && log "DEADLINE RISK: permit pass still running after 04:00Z (strict reconcile needs permits_complete)"
    exit 0
  fi
  lag=$(( $(now) - $(date -u -d "$(jq -r .updatedAt <<<"$summary")" +%s) ))
  (( lag < 120 )) && { log "ledger updated ${lag}s ago; letting it settle"; exit 0; }

  # 2. Strict reconcile + assemble ------------------------------------------------------------
  log "running strict reconcile --assemble county"
  cd "$RT" || transient "no runtime dir"
  rec=$("$NODE" --env-file-if-exists=.env bin/reconcile-county.mjs --county "$COUNTY" --job "$JOB" \
        --seed "seeds/$COUNTY.csv" --strict --assemble "$GROUP" 2>>"$SD/reconcile.stderr")
  rc=$?
  tail -n1 <<<"$rec" > "$SD/reconcile.json"
  failed=$(jq -r '.failedGates // [] | join(",")' "$SD/reconcile.json" 2>/dev/null)
  log "reconcile rc=$rc failed=[${failed}] counts=$(jq -c .counts "$SD/reconcile.json" 2>/dev/null) assembly=$(jq -c .assembly "$SD/reconcile.json" 2>/dev/null)"
  if [[ $rc == 2 || ! -s $SD/reconcile.json ]]; then transient "reconcile could not run ($(tail -c 300 "$SD/reconcile.stderr" 2>/dev/null))"; fi
  if [[ $rc != 0 ]]; then
    hard_stop "strict reconcile failed gates: $failed ($(jq -c '[.gates[] | select(.status=="fail") | {name,detail}]' "$SD/reconcile.json"))"
  fi
  parcels=$(jq -r '.assembly.parcels // 0' "$SD/reconcile.json")
  [[ $(jq -r '.assembly.skipped // false' "$SD/reconcile.json") == true || $parcels == 0 ]] && hard_stop "assembly produced no county group"
  mark reconciled "$(ts) parcels=$parcels"
fi

# 3. Lexicon mode + one cobb-services restart -----------------------------------------------------
if ! has services-restarted; then
  if lexicon_live_ok; then set_lexicon_mode live
  elif (( $(now) >= OFFLINE_AFTER )); then
    log "live lexicon manifest still failing at/after 04:00Z: validating with cached content-addressed schemas (ELEPHANT_OFFLINE=1)"
    set_lexicon_mode offline
  else transient "lexicon manifest not serving; live mode required before 04:00Z"
  fi
  restart_services
  mark services-restarted
fi

# 4. Atlas clone (fresh from main, branch publish/ga-cobb) ----------------------------------------
if ! has pg-started; then
  if [[ ! -d $ATLAS/.git ]]; then
    gh repo clone elephant-xyz/atlas "$ATLAS" -- --quiet >>"$LOG" 2>&1 || transient "atlas clone failed"
    git -C "$ATLAS" checkout -q -b "$BRANCH" origin/main || hard_stop "atlas branch setup failed"
    (cd "$ATLAS" && "$NPM" ci --silent >>"$LOG" 2>&1) || transient "atlas npm ci failed"
  fi
  [[ $(git -C "$ATLAS" rev-parse --abbrev-ref HEAD) == "$BRANCH" ]] || hard_stop "atlas clone not on $BRANCH"
  [[ -z $(git -C "$ATLAS" status --porcelain) ]] || hard_stop "atlas clone not clean before export"
  git -C "$ATLAS" fetch -q origin main && git -C "$ATLAS" reset -q --hard origin/main || transient "atlas fetch failed"
fi

# 5. PublishGroup: start / wait / approve / upload -------------------------------------------------
start_pg() {
  local body
  body=$(jq -nc --arg c "$COUNTY" --arg j "$JOB" --arg g "$GROUP" --arg d "groups/$COUNTY/$JOB/$GROUP" \
    --arg p "$ATLAS_PAGE" --arg s "$ST" --arg f "$FIPS" \
    '{county:$c, jobId:$j, group:$g, groupDir:$d, atlasPage:$p, state:$s, fips:$f}')
  # No idempotency-key: a workflow run is already once-per-key (Restate rejects the header there).
  local resp code
  resp=$(curl -s -m 60 -w '\n%{http_code}' -X POST "$INGRESS/PublishGroup/$WF_KEY/run/send" \
    -H 'content-type: application/json' --data "$body")
  code=$(tail -n1 <<<"$resp")
  log "run/send HTTP $code: $(head -n -1 <<<"$resp" | head -c 500)"
  [[ $code == 2* ]] || transient "PublishGroup run/send failed (HTTP $code)"
  mark pg-started
  log "PublishGroup $WF_KEY started (groupDir groups/$COUNTY/$JOB/$GROUP, atlasPage $ATLAS_PAGE)"
}
if ! has pg-started; then
  st=$(pg_status) || transient "PublishGroup status unavailable"
  if [[ $(jq -r .phase <<<"$st") == not-started ]]; then start_pg; else mark pg-started; fi
fi

check_page() { # car_root tables_root -> 0 when the Atlas page matches
  [[ -s $ATLAS_PAGE ]] || return 1
  jq -e --arg c "$COUNTY" --arg s "$ST" --arg f "$FIPS" '.county==$c and .state==$s and .fips==$f and (.groups.county.schema|type=="string" and length>0)' "$ATLAS_PAGE" >/dev/null || return 1
  $CARTOOL same "$(jq -r .groups.county.cid "$ATLAS_PAGE")" "$1" && $CARTOOL same "$(jq -r .groups.county.tables "$ATLAS_PAGE")" "$2"
}

s3_fallback() { # car_root tables_root
  local car_root=$1 tables_root=$2 key cid full tkey
  log "S3 fallback: Filebase S3 import=car outside PublishGroup"
  [[ -s $CAR ]] || hard_stop "county CAR missing at $CAR"
  $CARTOOL same "$($CARTOOL root "$CAR")" "$car_root" || hard_stop "local CAR root differs from hash root $car_root"
  key="$S3_PREFIX/import/$COUNTY-$GROUP-$car_root.car"
  cid=$(s3_head_cid "$key")
  if [[ -z $cid ]]; then
    log "S3 put county CAR ($(du -h "$CAR" | cut -f1)) key $key"
    s3_put "$CAR" "$key" car || transient "S3 county CAR upload failed"
    for _ in $(seq 1 30); do cid=$(s3_head_cid "$key"); [[ -n $cid ]] && break; sleep 20; done
  fi
  [[ -n $cid ]] || transient "S3 county CAR has no x-amz-meta-cid yet"
  $CARTOOL same "$cid" "$car_root" || hard_stop "S3 county CAR x-amz-meta-cid $cid != CAR root $car_root"
  log "S3 county CAR imported: cid $cid matches root"

  # Tables: a CAR rooted at the tables block holding every reachable block (tables.car + archive).
  full=$OUT/tables-full.car
  tkey="$S3_PREFIX/import/$COUNTY-$GROUP-tables-full-$tables_root.car"
  local tcid; tcid=$(s3_head_cid "$tkey")
  if [[ -z $tcid ]]; then
    local troot=""
    # The tables block links each Parquet part by its UnixFS CID; tables.car holds the block only.
    # Rebuild every part's DAG (each root proven equal to its link), then append the archive.
    if [[ -s $OUT/tables/tables.car ]] && $CARTOOL same "$($CARTOOL root "$OUT/tables/tables.car")" "$tables_root" \
       && "$NODE" "$CODE/pipeline/publish-tools/parts-car.mjs" write "$OUT/tables" kubo-256k-174 "$OUT/tables-parts.car" >/dev/null 2>>"$LOG"; then
      troot=$($CARTOOL concat "$full" "$OUT/tables-parts.car" "$CAR" 2>>"$LOG")
    fi
    if [[ -n $troot ]] && $CARTOOL same "$troot" "$tables_root"; then
      log "packed tables CAR root $troot == export-tables root; S3 put key $tkey"
      s3_put "$full" "$tkey" car || transient "S3 tables CAR upload failed"
      for _ in $(seq 1 30); do tcid=$(s3_head_cid "$tkey"); [[ -n $tcid ]] && break; sleep 20; done
      [[ -n $tcid ]] || transient "S3 tables CAR has no x-amz-meta-cid yet"
    else
      log "cannot reproduce tables root from a packed CAR; retrying CLI upload of tables with long timeout"
      with_filebase "$CLI" --json upload "$OUT/tables" --timeout 1800 --output-json "$OUT/upload-tables-retry.json" >/dev/null 2>>"$SD/cli-upload.stderr" \
        || transient "CLI tables upload retry failed ($(tail -n1 "$SD/cli-upload.stderr" | redact | cut -c1-300))"
      tcid=$(jq -r '.cid // .root // empty' "$OUT/upload-tables-retry.json")
    fi
  fi
  $CARTOOL same "$tcid" "$tables_root" || hard_stop "tables upload cid $tcid != tables root $tables_root"
  rm -f "$full" "$OUT/tables-parts.car"
  log "tables root $tables_root uploaded (cid $tcid)"
  jq -n --arg m "filebase-s3-import-car" --arg car "$car_root" --arg carKey "$key" --arg carCid "$cid" \
    --arg tables "$tables_root" --arg tablesKey "$tkey" --arg tablesCid "$tcid" --arg at "$(ts)" \
    '{method:$m, at:$at, car:{root:$car, key:$carKey, xAmzMetaCid:$carCid}, tables:{root:$tables, key:$tablesKey, cid:$tablesCid}}' \
    > "$OUT/upload-s3-fallback.json"
  mark upload-method "filebase-s3-import-car (fallback; PublishGroup CLI upload stuck)"
}

while ! has uploaded; do
  st=$(pg_status) || transient "PublishGroup status unavailable"
  phase=$(jq -r .phase <<<"$st")
  inv=$(pg_invocation 2>/dev/null || echo '{}')
  istatus=$(jq -r '.status // "?"' <<<"$inv"); retries=$(jq -r '.retry_count // 0' <<<"$inv")
  cmd=$(jq -r '.cmd // ""' <<<"$inv"); lfail=$(jq -r '.last_failure // ""' <<<"$inv" | head -c 300)
  log "PublishGroup phase=$phase invocation=$istatus retries=$retries${cmd:+ cmd=$cmd}${lfail:+ last_failure=$lfail}"
  car_root=$(jq -r '.car.root // empty' <<<"$st"); tables_root=$(jq -r '.tables.root // empty' <<<"$st")
  case $phase in
    failed) hard_stop "PublishGroup failed: $(jq -r .error <<<"$st")" ;;
    rejected) hard_stop "PublishGroup rejected" ;;
    validating-group|hashing|validating-car|exporting-tables|not-started)
      if [[ $istatus == paused ]]; then
        log "PublishGroup invocation paused after retries; resuming"
        curl -sf -m 30 -X PATCH "$ADMIN/invocations/$(jq -r .id <<<"$inv")/resume" >/dev/null || log "resume failed"
      fi
      if [[ $(get lexicon-mode) == live && $retries -gt 0 ]] && grep -qiE 'lexicon|manifest|schema|HTTP 5[0-9][0-9]|could not (download|fetch)' <<<"$lfail" \
         && (( $(now) >= OFFLINE_AFTER )) && ! lexicon_live_ok; then
        log "lexicon still failing at/after 04:00Z during $phase: switching to cached schemas (ELEPHANT_OFFLINE=1)"
        set_lexicon_mode offline; restart_services
      fi ;;
    awaiting-approval)
      digest=$(jq -r '.groupDigest // empty' <<<"$st")
      [[ -n $digest && -n $car_root && -n $tables_root ]] || hard_stop "awaiting approval without digest/roots"
      check_page "$car_root" "$tables_root" || hard_stop "Atlas page does not match the CAR/tables roots"
      $CARTOOL same "$(jq -r .countyRoot "$OUT/tables-export.json")" "$car_root" || hard_stop "export countyRoot != hash root"
      if ! has approved; then
        body=$(jq -nc --arg a "$APPROVER" --arg d "$digest" '{approvedBy:$a, groupDigest:$d}')
        res=$(ingress "PublishGroup/$WF_KEY/approve" "$body") || transient "approve call failed"
        log "approved: $res (car root $car_root, tables root $tables_root, digest $digest)"
        mark approved "$digest"
      fi ;;
    uploading)
      has uploading-since || mark uploading-since "$(now)"
      waited=$(( ($(now) - $(get uploading-since)) / 60 ))
      if [[ $istatus == paused ]] || (( waited >= UPLOAD_STUCK_MIN )); then
        log "PublishGroup upload stuck (status $istatus, ${waited}m, retries $retries, cmd $cmd)"
        s3_fallback "$car_root" "$tables_root"
        mark uploaded "$car_root $tables_root"
        break
      fi ;;
    uploaded)
      jq -e '.uploads.car.verified and .uploads.tables.verified' <<<"$st" >/dev/null || hard_stop "PublishGroup uploaded without verified readback"
      ccid=$(jq -r '.uploads.car.cid // empty' <<<"$st"); tcid=$(jq -r '.uploads.tables.cid // empty' <<<"$st")
      [[ -z $ccid ]] || $CARTOOL same "$ccid" "$car_root" || hard_stop "uploaded CAR cid $ccid != root $car_root"
      [[ -z $tcid ]] || $CARTOOL same "$tcid" "$tables_root" || hard_stop "uploaded tables cid $tcid != root $tables_root"
      has upload-method || mark upload-method "elephant-cli upload (Kubo RPC, Filebase) with CLI readback"
      mark uploaded "$car_root $tables_root"
      break ;;
  esac
  (( $(now) - TICK_START > TICK_BUDGET_S )) && { log "tick budget used; continuing next tick"; exit 0; }
  sleep 30
done
read -r CAR_ROOT TABLES_ROOT < "$SD/uploaded"

# 6. Public gateway readback of both roots ----------------------------------------------------------
if ! has readback; then
  readback_block "$CAR_ROOT" || transient "gateway readback of archive root $CAR_ROOT not verified yet"
  readback_block "$TABLES_ROOT" || transient "gateway readback of tables root $TABLES_ROOT not verified yet"
  jq -n --arg c "$GATEWAY/$CAR_ROOT" --arg t "$GATEWAY/$TABLES_ROOT" --arg at "$(ts)" \
    '{at:$at, method:"GET root block ?format=raw, sha2-256 checked against CID", archive:$c, tables:$t}' > "$SD/readback.json"
  mark readback
  log "gateway readback verified: $GATEWAY/$CAR_ROOT and $GATEWAY/$TABLES_ROOT"
fi

# 7. `car` file: the CAR as one IPFS file, so the Atlas gate downloads it in one request ----------
if ! has carfile && ! has carfile-skipped; then
  ckey="$S3_PREFIX/file/$COUNTY-$GROUP-$CAR_ROOT.car"
  fcid=$(s3_head_cid "$ckey")
  if [[ -z $fcid ]]; then
    if (( $(now) >= CARFILE_START_BEFORE )); then
      mark carfile-skipped "too late to start (after 04:00Z)"; log "car file upload skipped: too late to start"
    else
      log "S3 put CAR as plain file ($(du -h "$CAR" | cut -f1)) key $ckey"
      if s3_put "$CAR" "$ckey" plain $(( CARFILE_GIVE_UP - $(now) )); then
        for _ in $(seq 1 30); do fcid=$(s3_head_cid "$ckey"); [[ -n $fcid ]] && break; sleep 20; done
      fi
      if [[ -z $fcid ]]; then
        (( $(now) >= CARFILE_GIVE_UP )) && { mark carfile-skipped "upload did not finish by 04:50Z"; log "car file skipped (deadline)"; } \
          || transient "car file upload not finished"
      fi
    fi
  fi
  if [[ -n $fcid ]] && ! has carfile-skipped; then
    tmp=$(mktemp); ok=no
    for attempt in 1 2 3 4 5 6; do
      { curl -s -m 120 -r 0-65535 "$GATEWAY/$fcid" | head -c 65536 > "$tmp"; } 2>/dev/null
      if cmp -s "$tmp" <(head -c 65536 "$CAR"); then ok=yes; break; fi
      log "car file readback attempt $attempt not served yet"; sleep $((attempt * 20))
    done
    rm -f "$tmp"
    # Filebase reports a plain object's CID as CIDv0 (Qm...); Atlas pages need base32 CIDv1 (same multihash).
    fcid=$("$NODE" --input-type=module -e 'import { CID } from "'"$CODE"'/pipeline/publish-tools/node_modules/multiformats/dist/src/cid.js"; console.log(CID.parse(process.argv[1]).toV1().toString())' "$fcid") || transient "cid conversion failed"
    if [[ $ok == yes ]]; then mark carfile "$fcid"; log "car file $fcid readback verified (first 64 KiB match)"
    elif (( $(now) >= CARFILE_GIVE_UP )); then mark carfile-skipped "readback not served by 04:50Z"
    else transient "car file readback not served yet"; fi
  fi
fi

# 8. Atlas PR ---------------------------------------------------------------------------------------
if ! has pr-url; then
  cd "$ATLAS" || hard_stop "atlas clone missing"
  check_page "$CAR_ROOT" "$TABLES_ROOT" || hard_stop "Atlas page does not match uploaded roots"
  if has carfile; then
    jq --arg car "$(get carfile)" '.groups.county.car = $car' "$ATLAS_PAGE" > "$ATLAS_PAGE.tmp" && mv "$ATLAS_PAGE.tmp" "$ATLAS_PAGE"
  fi
  changed=$(git status --porcelain | awk '{print $2}' | sort -u | tr '\n' ' ')
  if [[ -n $changed && $changed != "counties/GA/cobb.json " ]]; then hard_stop "atlas clone has unexpected changes: $changed"; fi
  if [[ -n $changed ]]; then
    "$NPM" test >>"$LOG" 2>&1 || hard_stop "atlas npm test failed"
    "$NPM" run validate >>"$LOG" 2>&1 || hard_stop "atlas page validation failed"
    git add counties/GA/cobb.json
    git commit -q -m "Publish GA cobb county group (Oracle full-20261126)

Archive $CAR_ROOT, tables $TABLES_ROOT.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" || hard_stop "atlas commit failed"
  fi
  [[ $(git rev-list --count origin/main..HEAD) -ge 1 ]] || hard_stop "nothing committed on $BRANCH"
  git push -q -u origin "$BRANCH" >>"$LOG" 2>&1 || transient "git push failed"

  # PR body
  TX=$OUT/tables-export.json
  props=$(jq -r '.tables.properties.rows // .tables.property.rows' "$TX")
  records=$(jq -r '[.tables | to_entries[] | select(.key != "properties") | .value.rows] | add' "$TX")
  schema=$(jq -r .groups.county.schema "$ATLAS_PAGE")
  carcid=$(get carfile)
  rc=$SD/reconcile.json
  {
    echo "## Cobb County, GA (FIPS 13067) — \`county\` group"
    echo
    echo "Oracle run \`$JOB\`, published by the runtime's PublishGroup workflow (\`$WF_KEY\`)."
    echo
    echo "| Group | Archive (\`cid\`) | Tables root | Schema | CAR file (\`car\`) |"
    echo "|---|---|---|---|---|"
    echo "| \`county\` | \`$CAR_ROOT\` | \`$TABLES_ROOT\` | \`$schema\` | ${carcid:+\`$carcid\`}${carcid:-not set} |"
    echo
    echo "- **Properties:** $props. **Records** (rows across all tables except \`properties\`): $records."
    echo "- **Reconcile (strict):** $(jq -r '[.gates[] | "\(.name) \(.status)"] | join(", ")' "$rc")."
    echo "  Counts: $(jq -c '.counts | {ready, dead, invalid, pending, failed}' "$rc")."
    echo "- **Elephant CLI:** 2.0.0-alpha.0, build 94db3af."
    echo "- **Lexicon:** $( [[ $(get lexicon-mode) == offline ]] && echo 'validated with the cached content-addressed schemas (ELEPHANT_OFFLINE=1), because the live lexicon manifest was still returning errors at 04:00 UTC' || echo 'validated against the live lexicon manifest')."
    echo "- **Upload:** $(get upload-method)."
    echo "- **Readback** (root block fetched with \`?format=raw\` and its bytes checked against the CID):"
    echo "  - archive: $GATEWAY/$CAR_ROOT"
    echo "  - tables: $GATEWAY/$TABLES_ROOT"
    [[ -n $carcid ]] && echo "  - CAR file: $GATEWAY/$carcid (first 64 KiB compared with the local CAR)"
    echo
    echo "<details><summary>Table rows</summary>"
    echo
    jq -r '.tables | to_entries[] | "- `\(.key)`: \(.value.rows)"' "$TX"
    echo
    echo "</details>"
    echo
    echo "The permit pass output (\`property_improvement\` group from Cobb permit portals) is not assembled as a"
    echo "lexicon group by this runtime yet, so it follows in a second PR. The \`county\` archive above carries"
    echo "appraisal-side improvements only."
    echo
    echo "Only \`counties/GA/cobb.json\` changes. Code owners merge."
    echo
    echo "🤖 Generated with [Claude Code](https://claude.com/claude-code)"
  } > "$SD/pr-body.md"

  url=$(gh pr list -R elephant-xyz/atlas --head "$BRANCH" --state open --json url --jq '.[0].url' 2>/dev/null)
  if [[ -z $url ]]; then
    url=$(gh pr create -R elephant-xyz/atlas --base main --head "$BRANCH" \
      --title "Publish GA cobb: county group (Oracle full-20261126)" --body-file "$SD/pr-body.md" 2>>"$LOG" | tail -n1)
  fi
  [[ $url == https://github.com/* ]] || transient "gh pr create failed"
  mark pr-url "$url"
  log "Atlas PR opened: $url"
fi
PR=$(get pr-url)

# 9. Coverage report ---------------------------------------------------------------------------------
if ! has coverage; then
  if [[ -n ${COUNTY_COVERAGE_AUTOPUSH:-} ]] && bash "$COUNTY_COVERAGE_AUTOPUSH" >>"$LOG" 2>&1 \
     && gh workflow run county-coverage.yml -R prismteam-ai/meet-backfill-progress-report --ref main >>"$LOG" 2>&1; then
    mark coverage; log "coverage pushed and county-coverage.yml dispatched"
  else
    n=$(( $(get coverage-attempts || echo 0) + 1 )); mark coverage-attempts "$n"
    log "coverage push/dispatch failed (attempt $n)"; (( n >= 4 )) && mark coverage "gave up after $n attempts"
  fi
fi

# 10. validate check -----------------------------------------------------------------------------------
checks=$(gh pr checks "$PR" -R elephant-xyz/atlas --json name,state,bucket,link 2>/dev/null)
vb=$(jq -r '[.[] | select(.name=="validate")][0].bucket // "pending"' <<<"${checks:-[]}")
vlink=$(jq -r '[.[] | select(.name=="validate")][0].link // ""' <<<"${checks:-[]}")
log "validate check: $vb $vlink"
case $vb in
  pass) mark validate-status "pass $vlink"; mark DONE; log "DONE: PR $PR validate passed; disabling timer"; disable_timer ;;
  fail|cancel)
    if ! has validate-rerun; then
      run=$(sed -nE 's#.*/actions/runs/([0-9]+).*#\1#p' <<<"$vlink")
      [[ -n $run ]] && gh run rerun "$run" --failed -R elephant-xyz/atlas >>"$LOG" 2>&1
      mark validate-rerun "$run"; log "validate $vb: re-ran failed jobs once (run $run)"
    else
      mark validate-status "$vb $vlink"; mark DONE; log "DONE: PR $PR validate $vb after one rerun; disabling timer"; disable_timer
    fi ;;
  *) mark validate-status "pending $vlink" ;;
esac
exit 0
