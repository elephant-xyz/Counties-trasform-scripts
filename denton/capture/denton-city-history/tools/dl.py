import json,sys,os,hashlib,time,urllib.request,urllib.parse,re,datetime
scr=sys.argv[1]; raw=sys.argv[2]
pk=['building-inspections-monthly-permit-report','building-inspections-weekly-permit-report','building-safety-yearly-permits','ffbf8782-b192-4f73-89e3-2a6167a60cc5']
man_path=os.path.join(raw,'manifest.jsonl')
done={}
if os.path.exists(man_path):
    for l in open(man_path):
        m=json.loads(l); 
        if m.get('status')==200: done[m['resource_id']]=m
os.makedirs(os.path.join(raw,'ckan-api'),exist_ok=True)
out=open(man_path,'a')
for p in pk:
    src=os.path.join(scr,p+'.json')
    b=open(src,'rb').read()
    ap=os.path.join(raw,'ckan-api',p+'.package_show.json'); open(ap,'wb').write(b)
    d=json.loads(b)['result']
    sub=os.path.join(raw,p); os.makedirs(sub,exist_ok=True)
    for r in d['resources']:
        if r['id'] in done: continue
        url=r['url']; fn=r['id'][:8]+'__'+os.path.basename(urllib.parse.urlparse(url).path)
        t0=time.time(); ts=datetime.datetime.now(datetime.timezone.utc).isoformat()
        rec={'package':p,'resource_id':r['id'],'resource_name':r['name'],'format':r.get('format'),'url':url,'fetched_at_utc':ts,'resource_created':r.get('created'),'resource_last_modified':r.get('last_modified')}
        try:
            import subprocess
            fp=os.path.join(sub,fn)
            o=subprocess.run(['curl','-s','-L','-m','300','-A','Mozilla/5.0','-o',fp,'-w','%{http_code}\t%{content_type}',url],capture_output=True,text=True)
            code,ct=(o.stdout.split('\t')+[''])[:2]; rec['status']=int(code) if code.isdigit() else code; rec['content_type']=ct
            data=open(fp,'rb').read()
            if rec['status']!=200: os.remove(fp); raise Exception('http '+code)
            rec.update(path=os.path.relpath(fp,raw),bytes=len(data),sha256=hashlib.sha256(data).hexdigest())
        except Exception as e:
            rec['status']=getattr(e,'code',None) or 'error'; rec['error']=str(e)[:200]
        rec['seconds']=round(time.time()-t0,2)
        out.write(json.dumps(rec)+'\n'); out.flush()
        time.sleep(0.5)
