#!/usr/bin/env python3
"""Paced GET with receipts. usage: get.py URL [label]. Per-host min gap: 2 s (6 s for web.archive.org),
or the host's Crawl-delay if larger. Refuses if robots.txt not yet saved for host. Stops on 401/403/429."""
import sys,os,time,json,hashlib,urllib.request,urllib.parse,re,ssl
BASE=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW=os.path.join(BASE,'raw'); STATE=os.path.join(BASE,'scripts','.hoststate.json')
UA='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
def load():
    try: return json.load(open(STATE))
    except Exception: return {}
def fetch(url,label=None,robots=False):
    st=load(); h=urllib.parse.urlsplit(url).netloc.lower()
    hs=st.setdefault(h,{})
    if not robots and 'robots_checked' not in hs: sys.exit(f'robots.txt not checked for {h}')
    if hs.get('stopped'): sys.exit(f'host {h} stopped: {hs["stopped"]}')
    gap=max(6.0 if 'archive.org' in h else 2.0, float(hs.get('crawl_delay',0)))
    w=hs.get('last',0)+gap-time.time()
    if w>0: time.sleep(w)
    req=urllib.request.Request(url,headers={'User-Agent':UA,'Accept-Language':'en-US,en;q=0.9'})
    t=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime()); status=None; body=b''; final=url
    try:
        r=urllib.request.urlopen(req,timeout=90); status=r.status; body=r.read(); final=r.geturl()
    except urllib.error.HTTPError as e:
        status=e.code; body=e.read() or b''
    except Exception as e:
        status='ERR:'+type(e).__name__+':'+str(e)[:120]
    hs['last']=time.time()
    d=os.path.join(RAW,re.sub(r'[^A-Za-z0-9.-]','_',h)); os.makedirs(d,exist_ok=True)
    sha=hashlib.sha256(body).hexdigest()
    name=label or sha[:16]
    p=os.path.join(d,name); open(p,'wb').write(body)
    if status in (401,403,429): hs['stopped']=f'{status} at {t} {url}'
    json.dump(st,open(STATE,'w'),indent=1)
    rec={'url':url,'final_url':final,'fetched_at':t,'status':status,'bytes':len(body),'sha256':sha,'file':os.path.relpath(p,BASE)}
    open(os.path.join(BASE,'receipts.ndjson'),'a').write(json.dumps(rec)+'\n')
    return rec,body
if __name__=='__main__':
    url=sys.argv[1]; lab=sys.argv[2] if len(sys.argv)>2 else None
    robots=url.endswith('/robots.txt')
    rec,body=fetch(url,lab,robots)
    if robots:
        st=load(); h=urllib.parse.urlsplit(url).netloc.lower()
        st[h]['robots_checked']=rec['fetched_at']; st[h]['robots_status']=rec['status']
        m=re.search(rb'(?i)crawl-delay:\s*([0-9.]+)',body) if rec['status']==200 else None
        if m: st[h]['crawl_delay']=float(m.group(1))
        json.dump(st,open(STATE,'w'),indent=1)
    print(json.dumps(rec))
