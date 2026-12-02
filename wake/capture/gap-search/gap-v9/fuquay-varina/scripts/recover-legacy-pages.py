#!/usr/bin/env python3
import os
"""Offline: re-parse saved legacy-harvest pages and append to legacy-harvest/rows.ndjson any row whose detail_id was not kept
(search() dedupes by number inside a slice; a few BB numbers repeat at two addresses). No requests."""
import json,gzip,re,importlib.util
from pathlib import Path
W=Path(os.environ['WAKE_WORK_DIR']); B=W/'track-e/gap-v9/fuquay-varina'; H=B/'legacy-harvest'
spec=importlib.util.spec_from_file_location('es',W/'track-b/scripts/apex-esuite.py'); es=importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
held={json.loads(l)['detail_id'] for l in open(W/'track-b/fuquay/harvest/rows.ndjson')}|{json.loads(l)['detail_id'] for l in open(B/'parsed/esuite-dropped-duplicates.ndjson')}
kept={json.loads(l)['detail_id'] for l in open(H/'rows.ndjson')}
rec={json.loads(l)['n']:json.loads(l) for l in open(H/'receipts.ndjson') if '"status"' in l}
lastget=None; add=[]
for n in sorted(rec):
    r=rec[n]
    if r['method']=='GET': lastget=r['url']
    p=H/'pages'/f'{n:05d}.html.gz'
    if not p.exists(): continue
    tid=re.search(r'permitType=(\d+)',lastget).group(1); tok=re.search(r'permitNumber=([^&]*)',lastget).group(1)
    for x in es.Client.parse(gzip.decompress(p.read_bytes()).decode('utf-8','replace'))['rows']:
        d=x['detail_id']
        if not d or d in kept or d in held: continue
        kept.add(d); add.append({**x,'type_id':tid,'leaf':tok,'legacy':not re.match(r'\d{4}-',x['number'] or ''),'request_url':lastget,'receipt_n_last':n,'recovered_offline':True})
with open(H/'rows.ndjson','a') as f:
    for x in add: f.write(json.dumps(x)+'\n')
print('recovered',len(add))
