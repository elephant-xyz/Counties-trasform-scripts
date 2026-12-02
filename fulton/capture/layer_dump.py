# usage: layer_dump.py <layer_url> <oid> <pagesize> <fields> <out.jsonl>
# Each row carries _off/_n: the resultOffset/resultRecordCount of the page it came from.
import json,sys,urllib.request,urllib.parse,time
from concurrent.futures import ThreadPoolExecutor
url,oid,ps,fields,out=sys.argv[1:6]; ps=int(ps)
def get(p):
    p['f']='json'; err=None
    for i in range(6):
        try:
            with urllib.request.urlopen(url+'/query?'+urllib.parse.urlencode(p),timeout=120) as r: d=json.load(r)
            if 'error' in d: raise Exception(d['error'])
            return d
        except Exception as e: err=e; time.sleep(3*(i+1))
    raise err
n=get({'where':'1=1','returnCountOnly':'true'})['count']
def page(off):
    d=get({'where':'1=1','outFields':fields,'orderByFields':oid,'resultOffset':off,'resultRecordCount':ps,'returnGeometry':'false'})
    rows=[dict(f['attributes'],_off=off,_n=ps) for f in d['features']]
    if len(rows)<min(ps,n-off): raise Exception(f'short page at {off}: {len(rows)}')
    return rows
tot=0
with open(out,'w') as fo, ThreadPoolExecutor(3) as ex:
    for rows in ex.map(page, range(0,n,ps)):
        for a in rows: fo.write(json.dumps(a)+'\n')
        tot+=len(rows)
print(url.split('/services/')[1],'count',n,'wrote',tot,file=sys.stderr)
