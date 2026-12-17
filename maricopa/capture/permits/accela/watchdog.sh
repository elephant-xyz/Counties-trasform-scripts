#!/bin/zsh
# Watchdog for the Maricopa permit harvests in the Oracle runtime (replaces county-repair-job/repair/collector-watchdog.sh, 2026-12-01).
# Every 10 min: if aca-queue.sh or tempe-slow.sh is not running and its log does not end in a final line (queue end, finished,
# challenge / 429 stop, gave up), wait 15 min and start it again with the same settings (it resumes from receipts). At most 8 restarts each.
# A challenge / CAPTCHA / login wall is never retried.
#   nohup zsh capture/permits/accela/watchdog.sh >> $DATA_DIR/logs/maricopa-az/watchdog.log 2>&1 &
H=${0:A:h}
DATA_DIR=${DATA_DIR:?set DATA_DIR}; RT=${DATA_DIR:h}; L=$DATA_DIR/logs/maricopa-az
echo $$ > $L/watchdog.pid
typeset -A N; N[aca]=0; N[tempe]=0
log() { echo "$(date '+%Y-%m-%d %H:%M:%S %Z') $*"; }
start() {
  if [[ $1 == aca ]]; then (cd $RT && ACA_TODAY=${ACA_TODAY:-2026-11-29} ACA_SKIP=${ACA_SKIP:-"QC AVONDALE PARADISEVLY"} nohup zsh $H/aca-queue.sh >> $L/aca-queue.log 2>&1 < /dev/null &)
  else (cd $RT && nohup zsh $H/tempe-slow.sh >> $L/tempe-slow.log 2>&1 < /dev/null &); fi
}
log "watchdog start"
while true; do
  for c in aca tempe; do
    [[ ${N[$c]} == done ]] && continue
    if [[ $c == aca ]]; then pat='harvest/aca-queue.sh'; lf=$L/aca-queue.log; final='queue end|all agencies finished'
    else pat='harvest/tempe-slow.sh'; lf=$L/tempe-slow.log; final='finished all windows|not restarting|gave up'; fi
    pgrep -f "$pat" >/dev/null && continue
    t=$(tail -25 $lf 2>/dev/null)
    if echo "$t" | grep -qE "$final"; then log "$c finished or stopped for good: $(echo "$t" | grep -E "$final" | tail -1 | cut -c1-160)"; N[$c]=done; continue; fi
    if echo "$t" | grep -qiE 'challenge|captcha|login wall'; then log "$c stopped on a challenge/login: NOT restarting"; N[$c]=done; continue; fi
    if (( N[$c] >= 8 )); then log "$c died 8 times: giving up"; N[$c]=done; continue; fi
    log "$c not running and not finished; restarting in 15 min"; sleep 900
    pgrep -f "$pat" >/dev/null && continue
    N[$c]=$(( N[$c] + 1 )); start $c; log "$c restarted (#${N[$c]})"
  done
  [[ ${N[aca]} == done && ${N[tempe]} == done ]] && { log "both harvests finished or stopped for good; watchdog exiting"; exit 0; }
  sleep 600
done
