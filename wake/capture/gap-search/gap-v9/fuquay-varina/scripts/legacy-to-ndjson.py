#!/usr/bin/env python3
"""legacy-harvest/rows.ndjson -> parsed/esuite-legacy.ndjson (one permit per line) with the exact request and its receipt.
The leaf GET URL is the request; rows beyond the first 10 came from ASP.NET postbacks on that URL (receipt_n range kept)."""
import json
from pathlib import Path
B=Path(__file__).resolve().parent.parent; H=B/'legacy-harvest'
rec={}
for l in open(H/'receipts.ndjson'):
    x=json.loads(l)
    if 'status' in x: rec[x['n']]=x
first={}
for n,x in sorted(rec.items()):
    if x['method']=='GET': first.setdefault(x['url'],[]).append(n)
out=open(B/'parsed/esuite-legacy.ndjson','w'); k=0
for l in open(H/'rows.ndjson'):
    r=json.loads(l); last=r['receipt_n_last']
    g=max([n for n in first.get(r['request_url'],[]) if n<=last] or [None])
    gr=rec.get(g) if g else None
    out.write(json.dumps({'source':'Town of Fuquay-Varina eSuite Public Search (search row)','permit_number':r['number'],'permit_type':r['type'],
      'type_id':r['type_id'],'status':r['status'],'address':r['address'],'legacy_numbering':r['legacy'],'issue_date':None,'pin':None,'latlon':None,
      'detail_id':r['detail_id'],'request':{'url':r['request_url'],'method':'GET','fetched_at':gr['fetched_at'] if gr else None,'status':gr['status'] if gr else None,
      'sha256':gr['sha256'] if gr else None,'saved_page':f'legacy-harvest/pages/{g:05d}.html.gz' if g else None,
      'receipt_n_first':g,'receipt_n_last':last,'postbacks':(last-g) if g else None}})+'\n'); k+=1
print('wrote',k)
