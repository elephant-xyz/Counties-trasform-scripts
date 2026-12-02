# Bounded Accela fingerprint probe: one anonymous General Search for one date window, optional first detail.
import re, sys, html, time, json, urllib.request, urllib.parse, http.cookiejar
BASE="https://aca-prod.accela.com/MECKLENBURG"
UA="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
start,end,out=sys.argv[1],sys.argv[2],sys.argv[3]
cj=http.cookiejar.CookieJar(); op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj)); op.addheaders=[("User-Agent",UA)]
url=BASE+"/Cap/CapHome.aspx?module=Building&TabName=Building"
t0=time.time(); page=op.open(url,timeout=60).read().decode("utf-8","ignore"); t1=time.time()
def hidden(p):
    d={}
    for m in re.finditer(r'<input[^>]+type="hidden"[^>]*>',p):
        n=re.search(r'name="([^"]*)"',m.group(0)); v=re.search(r'value="([^"]*)"',m.group(0))
        if n: d[n.group(1)]=html.unescape(v.group(1)) if v else ""
    return d
f=hidden(page)
P="ctl00$PlaceHolderMain$generalSearchForm$"
f.update({"__EVENTTARGET":"ctl00$PlaceHolderMain$btnNewSearch","__EVENTARGUMENT":"",
 P+"txtGSStartDate":start,P+"txtGSEndDate":end,P+"ddlGSPermitType":"",P+"txtGSPermitNumber":"",
 "ctl00$PlaceHolderMain$ddlSearchType":"0"})
req=urllib.request.Request(url,data=urllib.parse.urlencode(f).encode(),headers={"Content-Type":"application/x-www-form-urlencoded","Referer":url})
t2=time.time(); res=op.open(req,timeout=120).read().decode("utf-8","ignore"); t3=time.time()
open(out,"w").write(res)
txt=html.unescape(re.sub(r'<[^>]+>',' ',res)); txt=re.sub(r'\s+',' ',txt)
print(json.dumps({"get_s":round(t1-t0,2),"post_s":round(t3-t2,2),"bytes":len(res),
 "showing":re.findall(r'Showing [\d,\-\s]+of [\d,\+]+',txt)[:2],
 "captcha":bool(re.search('captcha',res,re.I)),
 "download_link":bool(re.search('Download results',res,re.I)),
 "record_ids":re.findall(r'CapDetail\.aspx\?[^"\']*',res)[:3],
 "msg":re.findall(r'(Your search returned no results|returned more than \d+[^.]*\.|Please narrow[^.]*\.)',txt)[:3]}))
