# Bounded volume sample of the issuer portal (Accela Citizen Access, Building module): for each date window, one
# anonymous General Search and one "Download results" export; record numbers are compared with the county GIS capture.
# Measurement only: nothing from these responses is transformed or published.
import re, sys, html, time, json, csv, io, gzip, glob, os, urllib.request, urllib.parse, http.cookiejar
BASE="https://aca-prod.accela.com/MECKLENBURG"; UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
W=os.path.join(os.environ['MECKLENBURG_WORK_DIR'], 'probe'); out=os.path.join(W,'accela-volume'); os.makedirs(out,exist_ok=True)
def hidden(p):
    d={}
    for m in re.finditer(r'<input[^>]+type="hidden"[^>]*>',p):
        n=re.search(r'name="([^"]*)"',m.group(0)); v=re.search(r'value="([^"]*)"',m.group(0))
        if n: d[n.group(1)]=html.unescape(v.group(1)) if v else ""
    return d
def window(start,end):
    cj=http.cookiejar.CookieJar(); op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj)); op.addheaders=[("User-Agent",UA)]
    url=BASE+"/Cap/CapHome.aspx?module=Building&TabName=Building"
    page=op.open(url,timeout=60).read().decode("utf-8","ignore"); time.sleep(2)
    P="ctl00$PlaceHolderMain$generalSearchForm$"; f=hidden(page)
    f.update({"__EVENTTARGET":"ctl00$PlaceHolderMain$btnNewSearch","__EVENTARGUMENT":"",P+"txtGSStartDate":start,P+"txtGSEndDate":end,P+"ddlGSPermitType":"",P+"txtGSPermitNumber":"","ctl00$PlaceHolderMain$ddlSearchType":"0"})
    res=op.open(urllib.request.Request(url,data=urllib.parse.urlencode(f).encode(),headers={"Content-Type":"application/x-www-form-urlencoded","Referer":url}),timeout=180).read().decode("utf-8","ignore"); time.sleep(2)
    txt=re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]+>',' ',res))); showing=re.findall(r'Showing [\d,\-\s]+of [\d,\+]+',txt)[:1]
    if re.search('captcha',res,re.I) and not re.search('Showing',txt): return {"window":[start,end],"captcha":True}
    f2=hidden(res); f2.update({"__EVENTTARGET":"ctl00$PlaceHolderMain$dgvPermitList$gdvPermitList$gdvPermitListtop4btnExport","__EVENTARGUMENT":"",P+"txtGSStartDate":start,P+"txtGSEndDate":end,"ctl00$PlaceHolderMain$ddlSearchType":"0"})
    r=op.open(urllib.request.Request(url,data=urllib.parse.urlencode(f2).encode(),headers={"Content-Type":"application/x-www-form-urlencoded","Referer":url}),timeout=300); body=r.read(); ct=r.headers.get('Content-Type',''); cd=r.headers.get('Content-Disposition','')
    if 'html' in ct.lower():  # the grid posts back, then the page's ExportCSV() loads the file in a hidden frame
        time.sleep(2); r=op.open(urllib.request.Request(BASE+"/Export2CSV.ashx?flag=0",headers={"Referer":url}),timeout=300); body=r.read(); ct=r.headers.get('Content-Type',''); cd=r.headers.get('Content-Disposition','')
    fn=os.path.join(out,f"export-{start.replace('/','')}-{end.replace('/','')}.bin"); open(fn,'wb').write(body)
    rows=[]
    if 'csv' in ct.lower() or 'attachment' in cd.lower() or body[:200].decode('utf-8','ignore').lstrip('﻿').startswith(('Date','"Date')):
        rows=list(csv.DictReader(io.StringIO(body.decode('utf-8-sig','ignore'))))
    return {"window":[start,end],"showing":showing,"export_content_type":ct,"export_bytes":len(body),"export_rows":len(rows),"columns":list(rows[0].keys()) if rows else None,"rows":rows}
layer=set()
for f in glob.glob(os.path.join(W,'..','capture','AccelaAllPermits','pages','*.json.gz')):
    for x in json.load(gzip.open(f))['features']: layer.add((x['attributes'].get('permit_number') or '').strip())
summary=[]
for start,end in [a.split('-') for a in sys.argv[1:]]:
    r=window(start,end); rows=r.pop('rows',[])
    if rows:
        key=next((k for k in rows[0] if 'record number' in k.lower()),None); tkey=next((k for k in rows[0] if 'record type' in k.lower()),None)
        nums=[(x.get(key) or '').strip() for x in rows]; inl=sum(1 for n in nums if n in layer)
        import collections
        r.update({"distinct_records":len(set(nums)),"in_gis_layer":inl,"not_in_gis_layer":len(nums)-inl,"not_in_layer_prefixes":collections.Counter(re.sub(r'\d+','#',n) for n in nums if n not in layer).most_common(12),"types":collections.Counter(x.get(tkey) for x in rows).most_common(8)})
    summary.append(r); print(json.dumps(r)[:1500],flush=True); time.sleep(3)
json.dump(summary,open(os.path.join(out,'summary.json'),'w'),indent=1)
