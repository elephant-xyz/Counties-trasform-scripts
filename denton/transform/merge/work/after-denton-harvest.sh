#!/bin/zsh
# 2026-11-30: after the City of Denton eTRAKiT 1995-2006 harvest (pid in $1) exits and has rebuilt
# snapshots/city-of-denton-etrakit, rebuild every work/addr-links-<source>.jsonl (ADDR-ONE-PID v1, all sources).
M=$HOME/oracle-jobs/tx-denton/permit-portals/merge
while kill -0 $1 2>/dev/null; do sleep 60; done
echo "$(date '+%F %I:%M %p %Z') harvest pid $1 exited"
cd $M && python3 -I build_addr_links_all.py && echo "$(date '+%F %I:%M %p %Z') addr-links rebuilt"
