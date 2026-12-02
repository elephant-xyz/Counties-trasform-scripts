#!/usr/bin/env python3
import os
"""Offline: re-parse the saved track-b Fuquay-Varina eSuite harvest pages (read-only) and emit every search row whose
detail_id the harvest did not keep (the harvest deduped on permit number, but eSuite numbers repeat across permit types)."""
import json,gzip,importlib.util,re
from pathlib import Path
W=Path(os.environ['WAKE_WORK_DIR']); H=W/'track-b/fuquay/harvest'
spec=importlib.util.spec_from_file_location('es',W/'track-b/scripts/apex-esuite.py'); es=importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
kept={json.loads(l)['detail_id'] for l in open(H/'rows.ndjson')}
rec={}
for l in open(H/'receipts.ndjson'):
    x=json.loads(l)
    if 'status' in x: rec[x['n']]=x
out=open(W/'track-e/gap-v9/fuquay-varina/parsed/esuite-dropped-duplicates.ndjson','w'); seen=set(); n=0
for p in sorted((H/'pages').glob('*.html.gz')):
    k=int(p.name.split('.')[0]); r=rec.get(k)
    page=gzip.decompress(p.read_bytes()).decode('utf-8','replace')
    for x in es.Client.parse(page)['rows']:
        d=x['detail_id']
        if d in kept or d in seen: continue
        if not x['number']:  # pending applications: number/type sit in differently styled divs; take the anchor text and the first div text
            row=re.search(r'<tr class="(?:even|odd)">(?:(?!</tr>).)*?id='+d+r'".*?</tr>',page,re.S)
            if row:
                a=re.search(r'ContractorPermitDetails\.aspx\?id='+d+r'">\s*([^<]+?)\s*</a>',row.group(0)); x['number']=a.group(1) if a else None
                for dv in re.findall(r'<div[^>]*>\s*([^<]+?)\s*</div>',row.group(0)):
                    if dv!=x['number'] and '(' not in dv: x['type']=dv; break
        seen.add(d); m=re.match(r'(\d{4})-',x['number'] or '')
        out.write(json.dumps({'source':'Town of Fuquay-Varina eSuite Public Search (search row)','permit_number':x['number'],'permit_type':x['type'],
          'status':x['status'],'address':x['address'],'number_year':m.group(1) if m else None,'issue_date':None,'pin':None,'detail_id':d,
          'request':{'url':r['url'],'method':r.get('method'),'fetched_at':r['fetched_at'],'status':r['status'],'sha256':r['sha256'],
                     'saved_page':str(p.relative_to(W)),'receipt_n':k} if r else None,'recovered_offline':True})+'\n'); n+=1
print('recovered',n)
