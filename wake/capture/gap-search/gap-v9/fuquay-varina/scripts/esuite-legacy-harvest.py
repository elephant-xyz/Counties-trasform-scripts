#!/usr/bin/env python3
import os
"""Fuquay-Varina eSuite Public Search: LEGACY (pre-2007, plain numeric numbers) permits, one permit type at a time.
Search rows only (type, number, status, address); never opens detail pages (login). 1 request / 2 s; one client; stops on
HTTP 401/403/429, CAPTCHA or login (track-b/scripts/apex-esuite.py Client, used read-only).
permitNumber is a CONTAINS filter capped at 100 'Permits found'. Tree over digit tokens: found >= 100 -> split token+digit;
else leaf: read every row (search() pages through). Every number contains its own prefixes, so the leaves together hold every
number of the type. Rows are kept by detail_id (numbers repeat across types). Modern 'YYYY-' rows are kept only if their
detail_id is not in the track-b harvest or the offline recovery. Resumable via slices.ndjson.
usage: esuite-legacy-harvest.py <out-dir> <typeId> [<typeId> ...]"""
import json,sys,re,time,importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('es',os.environ['WAKE_WORK_DIR'] + '/track-b/scripts/apex-esuite.py')
es=importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
W=Path(os.environ['WAKE_WORK_DIR']); BASE='https://esuite.fuquay-varina.org/esuite.permits/AdvancedSearchPage/AdvancedSearch.aspx'
held={json.loads(l)['detail_id'] for l in open(W/'track-b/fuquay/harvest/rows.ndjson')}
held|={json.loads(l)['detail_id'] for l in open(W/'track-e/gap-v9/fuquay-varina/parsed/esuite-dropped-duplicates.ndjson')}
out=Path(sys.argv[1]); out.mkdir(parents=True,exist_ok=True); CAP=100
c=es.Client(out,base=BASE)
done=set(); internal=set()
if (out/'slices.ndjson').exists():
    for l in open(out/'slices.ndjson'):
        x=json.loads(l); (internal if x['kind']=='internal' else done).add((x['type_id'],x['token']))
kept=set()
if (out/'rows.ndjson').exists(): kept={json.loads(l)['detail_id'] for l in open(out/'rows.ndjson')}
sl=open(out/'slices.ndjson','a'); rf=open(out/'rows.ndjson','a'); t0=time.time(); n0=c.n
for tid in sys.argv[2:]:
    stack=[str(d) for d in range(10)]
    while stack:
        tok=stack.pop(0); k=(tid,tok)
        if k in done: continue
        if k in internal: stack[0:0]=[tok+d for d in '0123456789']; continue
        try:
            u=c.url(tok,tid); s=c.get(u); p=es.Client.parse(s); found=p['found'] or 0
            if found>=CAP:
                internal.add(k); sl.write(json.dumps({'type_id':tid,'token':tok,'found':found,'kind':'internal','url':u})+'\n'); sl.flush()
                stack[0:0]=[tok+d for d in '0123456789']; continue
            r=c.search(tok,tid) if found>len(p['rows']) else {'rows':p['rows'],'url':u}
        except es.Stop as e:
            print(json.dumps({'STOP':str(e),'type_id':tid,'token':tok,'requests':c.n-n0}),flush=True); sys.exit(3)
        nk=0
        for x in r['rows']:
            d=x['detail_id']
            if not d or d in kept: continue
            modern=bool(re.match(r'\d{4}-',x['number'] or ''))
            if modern and d in held: continue
            kept.add(d); nk+=1
            rf.write(json.dumps({**x,'type_id':tid,'leaf':tok,'legacy':not modern,'request_url':u,'receipt_n_last':c.n})+'\n')
        rf.flush(); done.add(k)
        sl.write(json.dumps({'type_id':tid,'token':tok,'found':found,'kind':'leaf','rows_read':len(r['rows']),'kept':nk,'url':u})+'\n'); sl.flush()
        print(json.dumps({'type_id':tid,'leaf':tok,'found':found,'kept':nk,'total_kept':len(kept),'requests':c.n-n0,'elapsed_s':round(time.time()-t0)}),flush=True)
print(json.dumps({'status':'complete','types':sys.argv[2:],'kept':len(kept),'requests':c.n-n0,'elapsed_s':round(time.time()-t0)}),flush=True)
