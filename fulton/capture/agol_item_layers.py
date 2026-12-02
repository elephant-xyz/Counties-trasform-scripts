import json,sys,urllib.request,urllib.parse,time,datetime
def get(u,**p):
    p['f']='json'; time.sleep(1)
    with urllib.request.urlopen(u+'?'+urllib.parse.urlencode(p),timeout=60) as r: return json.load(r)
for item in sys.argv[1:]:
    it=get(f'https://www.arcgis.com/sharing/rest/content/items/{item}')
    url=it.get('url'); print('=====',it.get('title'),url)
    if not url: continue
    svc=get(url)
    layers=svc.get('layers',[])+svc.get('tables',[]) if 'layers' in svc or 'tables' in svc else [{'id':None,'name':svc.get('name')}]
    for l in layers:
        lu=url if l['id'] is None else f"{url}/{l['id']}"
        try:
            meta=get(lu); n=get(lu+'/query',where='1=1',returnCountOnly='true').get('count')
            dates=[f['name'] for f in meta.get('fields',[]) if f['type']=='esriFieldTypeDate']
            rng=[]
            for d in dates[:3]:
                st=get(lu+'/query',where='1=1',outStatistics=json.dumps([{'statisticType':'min','onStatisticField':d,'outStatisticFieldName':'a'},{'statisticType':'max','onStatisticField':d,'outStatisticFieldName':'b'}]))
                a=st.get('features',[{}])[0].get('attributes',{}) if st.get('features') else {}
                f=lambda v: datetime.datetime.utcfromtimestamp(v/1000).date() if isinstance(v,(int,float)) else v
                rng.append(f"{d}:{f(a.get('a'))}..{f(a.get('b'))}")
            print(' ',l['id'],l['name'],'count',n,rng, [f['name'] for f in meta.get('fields',[])][:25])
        except Exception as e: print(' ',l['id'],'ERR',e)
