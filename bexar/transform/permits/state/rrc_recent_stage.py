"""Stage RRC W-1 drilling permits approved on/after 2024-12-02 in Bexar (Oracle ruling 4 exception: live permits count
as Permitted, dated by approval). Inputs: res_029.html (public query) and detail/d*.html; link by GPS point in BCAD parcel.
usage: rrc_recent_stage.py <dir>"""
import re,sys,html,json,glob,hashlib,urllib.request,urllib.parse,datetime,os
import pyarrow.parquet as pq
D=sys.argv[1]; DATA_DIR = os.environ["BEXAR_DATA_DIR"]
def txt(p):
    t=open(p,encoding="latin-1").read(); s=re.sub(r'(?s)<script.*?</script>|<style.*?</style>','',t)
    return ' '.join(html.unescape(re.sub(r'<[^>]+>',' ',s)).split())
c7=set(map(str,pq.read_table(f"{DATA_DIR}/atlas/county7/county_property.parquet",columns=["parcel_identifier"]).column(0).to_pylist()))
links=[l.strip() for l in open(f"{D}/detail/links.txt")]
out=[]
for i,u in enumerate(links,1):
    p=f"{D}/detail/d{i}.html"; s=txt(p)
    g=lambda rx:(re.search(rx,s) or [None,None])[1]
    st=g(r'Status # (\d+)'); api=g(r'API # (\d{3}-\d{5})'); iss=g(r'Issued: (\d{2}/\d{2}/\d{4})')
    purpose=g(r'Basic Information: .*? (New Drill|Reenter|Recompletion|Reclass|Field Transfer|Re-Enter)\b')
    lease=g(r'Filing Purpose Welbore Profiles Lease Name Well # SWR Total Depth Horizontal Wellbore Stacked Lateral Parent Well DP # \S+(?: \S+)? \S+ (.*?) \d+ \d+')
    m=re.search(r'Latitude Degrees: (-?\d+) Latitude Minutes: (\d+) Latitude Seconds: ([\d.]+) Longitude Degrees: (-?\d+) Longitude Minutes: (\d+) Longitude Seconds: ([\d.]+)',s)
    lat=lon=None
    if m:
        a=[float(x) for x in m.groups()]; lat=a[0]+a[1]/60+a[2]/3600; lon=-(abs(a[3])+a[4]/60+a[5]/3600)
    else:
        m=re.search(r'Latitude: (-?[\d.]+) Longitude: (-?[\d.]+)',s)
        if m: lat=float(m.group(1)); lon=-abs(float(m.group(2)))
    pids=[]
    if lat:
        q=urllib.parse.urlencode({"geometry":f"{lon},{lat}","geometryType":"esriGeometryPoint","inSR":4326,"spatialRel":"esriSpatialRelIntersects","outFields":"PropID,Situs","returnGeometry":"false","f":"json"})
        r=json.load(urllib.request.urlopen("https://maps.bexar.org/arcgis/rest/services/Parcels/MapServer/0/query?"+q,timeout=60))
        pids=[(str(int(f["attributes"]["PropID"])),f["attributes"].get("Situs")) for f in r.get("features",[]) if f["attributes"].get("PropID")]
    iso=datetime.datetime.strptime(iss,"%m/%d/%Y").date().isoformat()
    rec={"status_no":st,"api":api,"issued":iso,"purpose":purpose,"lat":lat,"lon":lon,"parcels":pids,
         "detail_url":"https://webapps.rrc.texas.gov"+u,"detail_sha256":hashlib.sha256(open(p,"rb").read()).hexdigest()}
    ok=len({x[0] for x in pids})==1 and pids[0][0] in c7 and iso>="2024-12-02"
    rec["bcad_prop_id"]=pids[0][0] if ok else None
    rec["property_improvement"]={"source_http_request":{"method":"GET","url":"https://webapps.rrc.texas.gov"+u},
        "request_identifier":f"RRC-W1-{st}","permit_number":st,"improvement_type":"WellPermit",
        "improvement_action":"New" if purpose=="New Drill" else "Other","improvement_status":"Permitted",
        "permit_issue_date":iso,"application_received_date":None,"completion_date":None,"contractor_type":None,"permit_required":True}
    rec["flags"]={"approved_within_2y_live_permit":True,"spud_date_not_required":True}
    out.append(rec); print(st,api,iso,purpose,round(lat or 0,5),round(lon or 0,5),pids,"->",rec["bcad_prop_id"])
with open(f"{D}/rrc_recent_staged.jsonl","w") as f:
    for r in out: f.write(json.dumps(r)+"\n")
