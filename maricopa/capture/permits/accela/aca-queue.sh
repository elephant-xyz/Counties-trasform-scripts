#!/bin/zsh
# Maricopa AZ aca-prod.accela.com permit queue (Oracle runtime; moved from county-repair-job 2026-12-01).
# Same politeness as before: exactly ONE fetch-aca.mjs process at a time against aca-prod.accela.com,
# >= 12 s between requests, newest first. Years from this year down to ACA_FLOOR_YEAR (1990); inside each year the
# agencies CHANDLER, GOODYEAR, QC, AVONDALE, PARADISEVLY.
# Resume: fetch-aca.mjs skips windows that already have a receipt. New in Oracle: an agency-year whose month windows
# all have receipts is replayed from the receipts WITHOUT starting fetch-aca.mjs (no home-page request), so a restart
# sends no burst of requests and rebuilds the zero-year / drop counters from disk. A 12 s pause also separates
# consecutive fetch-aca.mjs processes, so the per-process gap holds across processes.
# Drops: two consecutive years with zero rows; exit 3 (login wall / challenge) at once; three consecutive error stops.
#   nohup zsh capture/permits/accela/aca-queue.sh >> $DATA_DIR/logs/maricopa-az/aca-queue.log 2>&1 &
H=${0:A:h}
DATA_DIR=${DATA_DIR:?set DATA_DIR}
D=$DATA_DIR/artifacts/permits/maricopa-az/v3
cd $D || exit 2
echo $$ > $DATA_DIR/logs/maricopa-az/aca-queue.pid
# ACA_TODAY caps the newest window (default today). The 2026-12-01 restart uses the old run's end date 2026-11-29 so
# already-collected 2026 months are not fetched again; a later refresh of the newest months is a separate pass.
TODAY=${ACA_TODAY:-$(date +%Y-%m-%d)}
FLOOR=${ACA_FLOOR_YEAR:-1990}
typeset -A MOD DIR ZERO FAIL DEAD
AGENCIES=(CHANDLER GOODYEAR QC AVONDALE PARADISEVLY)
MOD=(CHANDLER DevServices GOODYEAR Building QC Building AVONDALE Building PARADISEVLY Building)
DIR=(CHANDLER chandler GOODYEAR goodyear QC queen-creek AVONDALE avondale PARADISEVLY paradise-valley)
for ag in $AGENCIES; do ZERO[$ag]=0; FAIL[$ag]=0; DEAD[$ag]=0; done
# ACA_SKIP: agencies already dropped by an earlier run (space separated), e.g. "QC AVONDALE PARADISEVLY".
for ag in ${=ACA_SKIP}; do DEAD[$ag]=1; done
log() { echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) [queue] $*"; }
yearRows() { node -e '
const fs=require("fs"),p=require("path");const [dir,y]=process.argv.slice(1);let n=0,w=0;
try{for(const f of fs.readdirSync(dir))if(f.startsWith(y+"-")&&f.endsWith(".receipt.json")){n+=JSON.parse(fs.readFileSync(p.join(dir,f),"utf8")).rows||0;w++;}}catch{}
console.log(n+" "+w)' $1 $2; }
# 1 when every month window of <year> up to <to> has a receipt in <dir>
yearComplete() { node -e '
const fs=require("fs"),p=require("path");const [dir,y,to]=process.argv.slice(1);const end=new Date(to+"T00:00:00Z");
for(let m=0;m<12;m++){const s=new Date(Date.UTC(+y,m,1));if(s>end)break;const e=new Date(Math.min(Date.UTC(+y,m+1,1)-864e5,end.getTime()));
const tag=s.toISOString().slice(0,10)+"_"+e.toISOString().slice(0,10);if(!fs.existsSync(p.join(dir,tag+".receipt.json"))){console.log(0);process.exit(0);}}
console.log(1)' $1 $2 $3; }

log "start (oracle runtime $D): agencies $AGENCIES, skip ${ACA_SKIP:-none}, newest $TODAY, years ${TODAY[1,4]} -> $FLOOR"
for (( y = ${TODAY[1,4]}; y >= FLOOR; y-- )); do
  live=0
  for ag in $AGENCIES; do
    (( DEAD[$ag] )) && continue
    live=1
    from="$y-01-01"; to="$y-12-31"; [[ $to > $TODAY ]] && to=$TODAY
    out=source/${DIR[$ag]}
    if [[ $(yearComplete $out/grid $y $to) == 1 ]]; then
      rc=0; read rows wins <<< "$(yearRows $out/grid $y)"
      log "$ag $y already collected: $rows rows in $wins windows (skipped, no request)"
    else
      log "$ag ${MOD[$ag]} $from..$to"
      node $H/fetch-aca.mjs $ag ${MOD[$ag]} $out grid $from $to --window month --newest-first --delay-ms 12000
      rc=$?
      read rows wins <<< "$(yearRows $out/grid $y)"
      sleep 12
    fi
    if (( rc != 0 )); then
      FAIL[$ag]=$(( FAIL[$ag] + 1 )); log "$ag $y stopped on an error (exit $rc, failure ${FAIL[$ag]}); moving on"
      if (( rc == 3 )); then DEAD[$ag]=1; log "$ag dropped: login wall / challenge (exit 3), never retried"; continue; fi
      (( FAIL[$ag] >= 3 )) && { DEAD[$ag]=1; log "$ag dropped: three consecutive error stops"; continue; }
      log "waiting 15 min after a portal error before the next agency"; sleep 900
      continue
    fi
    FAIL[$ag]=0
    log "$ag $y done: $rows rows in $wins windows"
    if (( rows == 0 )); then ZERO[$ag]=$(( ZERO[$ag] + 1 )); else ZERO[$ag]=0; fi
    (( ZERO[$ag] >= 2 )) && { DEAD[$ag]=1; log "$ag finished: two consecutive years with zero rows"; }
  done
  (( live )) || { log "all agencies finished or dropped"; break; }
done
log "queue end"
