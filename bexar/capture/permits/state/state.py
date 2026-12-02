"""Texas statewide sources for Bexar: RRC drilling-permit query body, TDHCA installation downloads, TWDB well
reports.
usage: state.py <subcommand> <args>"""
import sys


# ---- rrc-dp-query: was rrc_dp_query.py
def cmd_rrc_dp_query():
    # usage: state.py rrc-dp-query fields.txt county start end -> urlencoded POST body (all form defaults + overrides)
    import sys,urllib.parse
    f,c,s,e=sys.argv[1:5]; d=[]
    for l in open(f):
        n,t,v=l.rstrip("\n").split("\t")
        if n=="resetButton": continue
        v={"countyNames":c,"approvedStart":s,"approvedEnd":e}.get(n,v)
        d.append((n,v))
    print(urllib.parse.urlencode(d))


# ---- tdhca-install: was mh_install.py
def cmd_tdhca_install():
    """TDHCA MHWeb 'Download Installation Records' (Form T) for one county, one calendar-year window per file.
usage: python3 -I state.py tdhca-install <out_dir> <county> <year> [<year>...]  (GET-only session flow: count -> wait -> prepare -> complete -> zip; receipts per step)"""
    import sys,os,re,json,time,hashlib,datetime,urllib.request,http.cookiejar,urllib.parse
    out,county,years=sys.argv[1],sys.argv[2],sys.argv[3:]
    os.makedirs(out,exist_ok=True); B='https://mhweb.tdhca.state.tx.us/mhweb/'
    UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36'
    def now(): return datetime.datetime.now(datetime.timezone.utc).isoformat()
    for y in years:
        fz=os.path.join(out,f'mh-install-{county.lower()}-{y}.zip')
        if os.path.exists(fz+'.receipt.json'): continue
        cj=http.cookiejar.CookieJar(); op=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
        steps=[]
        def get(u):
            s=time.time(); r=op.open(urllib.request.Request(u,headers={'User-Agent':UA}),timeout=180); b=r.read()
            steps.append({'method':'GET','url':u,'http_status':r.status,'bytes':len(b),'elapsed_s':round(time.time()-s,2),'at':now()}); time.sleep(3); return b
        ty='11' if y=='2026' else '12'
        q=urllib.parse.urlencode({'p_frmonth':'1','p_fryear':y,'p_tomonth':ty,'p_toyear':y,'p_county_name':county,'p_new_used':'','p_seller_name':'','p_retailer_lic_nbr':'','p_install_date':'','p_deposit_date':'','p_process_date':'','p_inspected_date':'','p_pass_fail':''})
        c=get(B+'installer_download_count.jsp?status=ACTORCAN&'+q+'&p_installer_lic_nbr=&submit=Submit').decode('latin-1')
        if re.search(r'captcha|Just a moment',c,re.I): print('challenge',y); sys.exit(3)
        m=re.search(r'([\d,]+) records were found',c); n=int(m.group(1).replace(',','')) if m else None
        get(B+'installer_download_wait.jsp?'+q)
        p=get(B+'installer_download_prepare.jsp?').decode('latin-1')
        z=re.search(r'installer_download_complete\.jsp\?itemNameZip=([A-Za-z0-9_]+\.zip)',p)
        if not z: print('no zip link',y,n); continue
        get(B+'installer_download_complete.jsp?itemNameZip='+z.group(1))
        zu='https://mhweb.tdhca.state.tx.us/mhwebout/'+z.group(1); s=time.time()
        b=op.open(urllib.request.Request(zu,headers={'User-Agent':UA}),timeout=300).read()
        open(fz,'wb').write(b)
        json.dump({'source_http_request':{'method':'GET','url':zu},'session_steps':steps,'reported_count':n,'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'elapsed_s':round(time.time()-s,2),'captured_at':now(),
                   'note':'zip name is generated per session; reproduce by replaying session_steps in one cookie session'},open(fz+'.receipt.json','w'),indent=1)
        print(y,n,len(b)); sys.stdout.flush(); time.sleep(3)


# ---- twdb-sdr: was sdr_bexar.py
def cmd_twdb_sdr():
    import csv,sys,collections
    csv.field_size_limit(10**8)
    src,out=sys.argv[1],sys.argv[2]
    r=csv.reader(open(src,encoding='latin-1',newline=''),delimiter='|',quoting=csv.QUOTE_NONE)
    h=next(r);i={k:j for j,k in enumerate(h)}
    keep=['WellReportTrackingNumber','DateSubmitted','DrillingStartDate','DrillingEndDate','TypeOfWork','ProposedUse','OwnerName','OwnerAddress1','OwnerCity','OwnerZip','WellAddress1','WellAddress2','WellCity','WellZip','CoordDDLat','CoordDDLong','CompanyName','DrillerName','LicenseNumber','County']
    w=csv.writer(open(out,'w',newline=''));w.writerow(keep);n=0
    for row in r:
        if len(row)<len(h): continue
        if row[i['County']].strip().lower()!='bexar': continue
        w.writerow([row[i[k]] for k in keep]);n+=1
    print(n)


COMMANDS = {
    'rrc-dp-query': cmd_rrc_dp_query,
    'tdhca-install': cmd_tdhca_install,
    'twdb-sdr': cmd_twdb_sdr,
}
HELP = {
    'rrc-dp-query': 'rrc-dp-query <fields.txt> <county> <start> <end>: urlencoded POST body',
    'twdb-sdr': 'twdb-sdr <SDR WellData.txt> <out.csv>: Bexar rows, selected columns',
}


def _call(name, *args):
    """Run subcommand <name> in this process with <args> as its command line."""
    saved = sys.argv
    sys.argv = [f"{saved[0]} {name}", *map(str, args)]
    try:
        COMMANDS[name]()
    finally:
        sys.argv = saved


def main():
    """Run one subcommand with the arguments the separate script took: <this file> <subcommand> <args...>."""
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip() + "\n\nsubcommands:", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        for n, f in COMMANDS.items():
            d = (HELP.get(n) or f.__doc__ or "").strip().splitlines()
            print(f"  {n:22s} {d[0] if d else ''}", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        sys.exit(0 if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help") else 2)
    name = sys.argv.pop(1)
    sys.argv[0] = f"{sys.argv[0]} {name}"
    COMMANDS[name]()


if __name__ == "__main__":
    main()
