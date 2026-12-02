#!/bin/bash
# Archived Cary "Permits Issued" monthly PDFs (residential: SF, MF, Res add/alter), Apr 2011 - Jun 2013 (before the held data window).
# One client, web.archive.org gap 8 s (pfetch.py); stops on 401/403/429/challenge.
cd ${WAKE_WORK_DIR}/track-e/gap-v11/cary
python3 -I - <<'PY' > work/report-queue.txt
import json,re,datetime
L=json.load(open('work/report-links.json'))
M={m:i for i,m in enumerate(['january','february','march','april','may','june','july','august','september','october','november','december'],1)}
for x in L:
    if x['kind'] not in ('sf','mf','resadd') or not x['month']: continue
    y,mn=x['month'].split(); mm=next((v for k,v in M.items() if k.startswith(mn.lower()[:3])),None)
    if (int(y),mm) > (2013,6): continue
    name=f"{x['kind']}-{y}-{mm:02d}-"+re.sub(r"[^A-Za-z0-9.]+","_",x['href'].rsplit("/",1)[-1])[-60:]
    print(name+'\t'+x['href'])
PY
while IFS=$'\t' read -r name href; do
  [ -s "raw/reports/raw/$name" ] && continue
  enc=$(python3 -I -c "import sys,urllib.parse;print(urllib.parse.quote(sys.argv[1],safe='/+'))" "$href")
  python3 -I scripts/pfetch.py raw/reports "http://web.archive.org/web/2013id_/http://www.townofcary.org$enc" "$name"
  rc=$?; if [ $rc -eq 4 ]; then echo "STOPPED on $name"; break; fi
done < work/report-queue.txt
echo DONE
