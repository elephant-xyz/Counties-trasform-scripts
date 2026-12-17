import sys,re,urllib.request,urllib.parse,http.cookiejar,html,time,hashlib,datetime
base='https://dntn.csqrcloud.com/community-etrakit/Search/permit.aspx'
cj=http.cookiejar.CookieJar(); op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
op.addheaders=[('User-Agent','Mozilla/5.0 (permit-research; anonymous)')]
page=op.open(base,timeout=30).read().decode('utf-8','replace')
def hidden(p):
    return {m.group(1):html.unescape(m.group(2)) for m in re.finditer(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"',p)}
outdir=sys.argv[1]
for term in sys.argv[2:]:
    f=hidden(page)
    f.update({'ctl00$cplMain$ddSearchBy':'Permit_Main.PERMIT_NO','ctl00$cplMain$ddSearchOper':'BEGINS WITH','ctl00$cplMain$txtSearchString':term,'__EVENTTARGET':'ctl00$cplMain$btnSearch','__EVENTARGUMENT':'','ctl00$ucLogin$ddlSelLogin':'Public'})
    t=time.time()
    r=op.open(base,data=urllib.parse.urlencode(f).encode(),timeout=60).read()
    s=r.decode('utf-8','replace')
    fn=f'{outdir}/etrakit-search-{term}.html'; open(fn,'wb').write(r)
    cap='g-recaptcha' in s or 'data-sitekey' in s
    rows=re.findall(r'>(\d{4}-\d{4})<',s)
    cnt=re.search(r'(\d[\d,]*)\s*(?:items? in|results?|records?)',s,re.I)
    print(term, datetime.datetime.utcnow().isoformat(), round(time.time()-t,2),'s captcha_widget=',cap,'n_numbers=',len(set(rows)),sorted(set(rows))[:5], cnt.group(0) if cnt else None, hashlib.sha256(r).hexdigest()[:16])
    page=s; time.sleep(3)
