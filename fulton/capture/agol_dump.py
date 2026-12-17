# usage: agol_dump.py <layer_url> <fields> <out.jsonl> [geom]
import json,sys,urllib.request,urllib.parse,time
from concurrent.futures import ThreadPoolExecutor
url,fields,out=sys.argv[1:4]; geom=len(sys.argv)>4
def get(p,retry=5):
    p['f']='json'
    for i in range(retry):
        try:
            req=urllib.request.Request(url+'/query?'+urllib.parse.urlencode(p))
            with urllib.request.urlopen(req,timeout=120) as r: d=json.load(r)
            if 'error' in d: raise Exception(d['error'])
            return d
        except Exception as e:
            time.sleep(2*(i+1)); err=e
    raise err
n=get({'where':'1=1','returnCountOnly':'true'})['count']
print('count',n,file=sys.stderr)
def page(off):
    p={'where':'1=1','outFields':fields,'orderByFields':'OBJECTID','resultOffset':off,'resultRecordCount':2000,'returnGeometry':'true' if geom else 'false'}
    if geom: p['outSR']=4326
    d=get(p); rows=[]
    for f in d['features']:
        a=f['attributes']
        if geom and f.get('geometry'): a['_x']=f['geometry'].get('x'); a['_y']=f['geometry'].get('y')
        rows.append(a)
    return rows
tot=0
with open(out,'w') as fo, ThreadPoolExecutor(4) as ex:
    for rows in ex.map(page, range(0,n,2000)):
        for a in rows: fo.write(json.dumps(a)+'\n')
        tot+=len(rows)
print('wrote',tot,file=sys.stderr)
