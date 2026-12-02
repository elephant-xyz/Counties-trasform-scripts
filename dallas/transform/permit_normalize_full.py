"""Full stage-1 permit normalization for the open, fully mined sources only:
City of Dallas delta (Socrata), Irving (ArcGIS open data), Grand Prairie legacy report export,
Farmers Branch open-data permits CSV, Dallas County unincorporated issued-permit PDFs.
EnerGov / MyGov / CityView pilots are deliberately excluded (not fully mined).

Every permit keeps its exact source request. Linking: official DCAD account printed by the
source (Grand Prairie PI_ATERNATE_ID), else exact unique DCAD situs address within the
jurisdiction's DCAD city. Ambiguous or unmatched permits stay unlinked and out of the archive.
"""
import json, os, re, datetime, urllib.parse, duckdb, glob, csv, io
from pypdf import PdfReader

WD = os.environ["DALLAS_WORKDIR"]
CAP = f"{WD}/captures/permits"
OUT = f"{WD}/work/permits"
os.makedirs(OUT, exist_ok=True)


def norm(s):
    s = (s or "").upper()
    s = re.sub(r"[^A-Z0-9 ]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def city_base(s):
    return norm(re.sub(r"\(DALLAS CO\)", "", s or ""))


def mdy(s):
    s = (s or "").strip()
    for fmt in ("%m/%d/%Y", "%m/%d/%y", "%Y-%m-%d"):
        try:
            d = datetime.datetime.strptime(s, fmt)
            if d.year > 2030:
                d = d.replace(year=d.year - 100)
            return d.strftime("%Y-%m-%d")
        except ValueError:
            pass
    return None


rows = []


def add(**k):
    k.setdefault("acct_hint", None); k.setdefault("status", None); k.setdefault("apply_date", None)
    k.setdefault("final_date", None); k.setdefault("work_class", None); k.setdefault("street_only", False)
    k["req"] = dict(k["req"]); k["req"]["url"] = urllib.parse.quote(k["req"]["url"], safe=":/%?=&")
    rows.append(k)


# City of Dallas delta ------------------------------------------------------------
rec = json.loads(open(f"{CAP}/dallas-city-delta/receipts.jsonl").readline())
pub = set(r[0] for r in duckdb.sql(f"select permit_number from '{WD}/published/permit_property_improvement.parquet'").fetchall())
for r in json.load(open(f"{CAP}/dallas-city-delta/nov2026.json")):
    issued = mdy(r["issued_date"])
    if r["permit_number"] in pub or issued < "2026-11-15":
        continue
    add(jur="dallas", permit_number=r["permit_number"], permit_type=r.get("permit_type"), issue_date=issued,
        description=r.get("work_description"), address=norm(r.get("street_address")), city="DALLAS",
        req=dict(method="GET", url=rec["url"], multiValueQueryString={k: [str(v)] for k, v in rec["params"].items()}))

# Irving (five ArcGIS layers + one CSV item, each with its own field names) ----------------
def ms(v):
    return datetime.datetime.utcfromtimestamp(v / 1000).strftime("%Y-%m-%d") if isinstance(v, (int, float)) else None


def irving_fields(a):
    g = lambda *ks: next((a[k] for k in ks if a.get(k) not in (None, "", "NULL", " ")), None)
    num = g("Permit__", "PERMIT_NO", "Permit_No", "Permit", "Permit No")
    issued = ms(g("Issued_Date", "issued", "Issued")) if isinstance(g("Issued_Date", "issued", "Issued"), (int, float)) else mdy(str(g("ISSUED", "issued") or ""))
    ptype = g("Permit_Type", "permittype", "PermitType")
    sub = g("Permit_SubType", "permitsubtype", "Designation", "Project")
    if a.get("StName"):
        addr = " ".join(str(x).strip() for x in (a.get("StNum"), a.get("StDir"), a.get("StName")) if x and str(x).strip())
    else:
        addr = (g("Address", "SITE_ADDR", "site_addr", "site addr") or "").split(",")[0]
    st = g("Status")
    fin = ms(a.get("Finaled")) if isinstance(a.get("Finaled"), (int, float)) else None
    return num, issued, ptype, sub, addr, st, fin, g("Project_Description", "DESCRIPTION", "description")


for line in open(f"{CAP}/irving/receipts.jsonl"):
    rc = json.loads(line)
    f = rc.get("saved") or ""
    if "__page" in f:
        feats = [ft["attributes"] for ft in json.load(open(f"{CAP}/irving/{f}")).get("features", [])]
        req = dict(method="GET", url=rc["url"], multiValueQueryString={k: [str(v)] for k, v in rc["params"].items()})
    elif f.endswith(".csv"):
        feats = list(csv.DictReader(open(f"{CAP}/irving/{f}", encoding="utf-8-sig")))
        req = dict(method="GET", url=rc["url"], multiValueQueryString={})
    else:
        continue
    for a in feats:
        num, issued, ptype, sub, addr, st, fin, desc = irving_fields(a)
        if not num:
            continue
        add(jur="irving", permit_number=str(num).strip(), permit_type=ptype, work_class=sub, status=st, issue_date=issued,
            final_date=fin, description=desc, address=norm(addr), city="IRVING", req=req)

# Grand Prairie legacy export ---------------------------------------------------------
for line in open(f"{CAP}/grand-prairie-legacy/receipts.jsonl"):
    rc = json.loads(line)
    if not (rc.get("saved") or "").endswith(".xls") or rc.get("http_status") != 200:
        continue
    req = dict(method="POST", url=rc["url"], body=urllib.parse.urlencode(rc["params"]),
               headers={"content-type": "application/x-www-form-urlencoded"})
    text = open(f"{CAP}/grand-prairie-legacy/{rc['saved']}", encoding="latin-1").read()
    for r in csv.DictReader(io.StringIO(text), delimiter="\t", quoting=csv.QUOTE_NONE):
        g = lambda k: (r.get(k) or "").strip()
        if not g("PERMIT_NO"):
            continue
        alt = re.sub(r"\s", "", g("PI_ATERNATE_ID"))
        add(jur="grand-prairie", permit_number=g("PERMIT_NO"), permit_type=g("AI_APPLICATION_TYPE") or g("TYPE"),
            work_class=g("TYPE"), status=g("AI_APPLICATION_STATUS"), issue_date=mdy(g("AI_PERMIT_ISSUE_DATE")),
            apply_date=mdy(g("AI_APPLICATION_DATE")), description=g("PD_DESCRIPTION"),
            address=norm(g("PI_ADDRESS") or g("ADDRESS")), city=city_base(g("PI_CITY")) or "GRAND PRAIRIE",
            acct_hint=alt if len(alt) == 17 else None, req=req)

# Farmers Branch open-data permits CSV --------------------------------------------------
for line in open(f"{CAP}/farmers-branch/receipts.jsonl"):
    rc = json.loads(line)
    if "building_permits" not in rc["url"]:
        continue
    for r in csv.DictReader(open(f"{CAP}/farmers-branch/{rc['saved']}", encoding="utf-8-sig")):
        parts = [p.strip() for p in (r.get("Address") or "").split(",")]
        add(jur="farmers-branch", permit_number=r["PermitNumber"].strip(), permit_type=r.get("PermitType"),
            work_class=r.get("Workclass"), status=r.get("PermitStatus"), issue_date=mdy(r.get("IssuedDate")),
            apply_date=mdy(r.get("ApplyDate")), description=r.get("PermitDescription"), address=norm(parts[0]),
            city=city_base(parts[1]) if len(parts) > 1 else "FARMERS BRANCH",
            req=dict(method="GET", url=rc["url"], multiValueQueryString={}))

# Dallas County unincorporated PDFs ------------------------------------------------------
pdfdir = f"{CAP}/dallas-county-unincorporated/duas-permit-reports"
LINE = re.compile(r"^(\d{4}-\d+-[A-Z]+)\s+(\d{2}/\d{2}/\d{4})\s+(.*)$")
ADDR = re.compile(r"(\d+[A-Za-z]?\s+[^,]+?),\s*([A-Za-z .]+?),\s*(\d{5})")
for line in open(f"{pdfdir}/receipts.jsonl"):
    rc = json.loads(line)
    fn = rc.get("saved") or rc.get("file") or ""
    if not fn.endswith(".pdf"):
        continue
    fn = os.path.basename(fn)
    req = dict(method="GET", url=rc["url"], multiValueQueryString={})
    text = "\n".join(p.extract_text() or "" for p in PdfReader(f"{pdfdir}/{fn}").pages)
    recs, cur = [], None
    for ln in text.splitlines():
        m = LINE.match(ln.strip())
        if m:
            cur = [m.group(1), m.group(2), m.group(3)]; recs.append(cur)
        elif cur is not None and ln.strip() and not ln.strip().startswith(("Permit #", "Monthly", "Dallas County")):
            cur[2] += " " + ln.strip()
    for num, d, rest in recs:
        a = ADDR.search(rest)
        ptype = rest[: a.start()].strip() if a else rest
        add(jur="dallas-county-unincorporated", permit_number=num, permit_type=ptype, issue_date=mdy(d), description=ptype,
            address=norm(re.sub(r"\.", "", a.group(1))) if a else None, city=None, street_only=True, req=req)

# Dedupe -----------------------------------------------------------------------------------
seen, uniq_rows = {}, []
for r in rows:
    key = (r["jur"], r["permit_number"], r["permit_type"] if r["jur"] == "grand-prairie" else "")
    if key in seen:
        old = seen[key]
        if not old["permit_type"] and r["permit_type"]:
            uniq_rows[uniq_rows.index(old)] = r; seen[key] = r
        continue
    seen[key] = r; uniq_rows.append(r)
with open(f"{OUT}/full_normalized.jsonl", "w") as f:
    for r in uniq_rows:
        f.write(json.dumps(r) + "\n")

# Link --------------------------------------------------------------------------------------
c = duckdb.connect()
c.create_function("norm", norm, return_type="VARCHAR")
c.create_function("city_base", city_base, return_type="VARCHAR")
c.sql(f"""create table situs as select i.ACCOUNT_NUM acct, norm(trim(STREET_NUM)||' '||coalesce(trim(STREET_HALF_NUM),'')||' '||trim(FULL_STREET_NAME)) addr,
   city_base(PROPERTY_CITY) city, v.CITY_JURIS_DESC juris from '{WD}/work/dcad/info_2026cur.parquet' i join '{WD}/work/dcad/val_2026cur.parquet' v using(ACCOUNT_NUM)
   where i.DIVISION_CD<>'BPP' and i.ACCOUNT_NUM in (select request_identifier from '{WD}/published/county_property.parquet')""")
c.sql("create table u_city as select addr, city, any_value(acct) acct, count(*) n from situs group by all")
c.sql("create table u_notown as select addr, any_value(acct) acct, count(*) n from situs where juris='NO TOWN' group by all")
c.sql(f"""create table p as select * from read_json('{OUT}/full_normalized.jsonl', format='newline_delimited', columns={{jur:'VARCHAR',permit_number:'VARCHAR',
   permit_type:'VARCHAR',work_class:'VARCHAR',status:'VARCHAR',issue_date:'VARCHAR',apply_date:'VARCHAR',final_date:'VARCHAR',description:'VARCHAR',
   address:'VARCHAR',city:'VARCHAR',acct_hint:'VARCHAR',street_only:'BOOLEAN',req:'JSON'}})""")
c.sql("""create table linked as select p.*,
  case when p.acct_hint in (select acct from situs) then p.acct_hint
       when p.street_only and n2.n=1 then n2.acct
       when not p.street_only and u.n=1 then u.acct end acct,
  case when p.acct_hint in (select acct from situs) then 'dcad_account'
       when p.street_only and n2.n=1 then 'exact_unique_situs_unincorporated'
       when not p.street_only and u.n=1 then 'exact_unique_situs'
       when coalesce(u.n, n2.n, 0)>1 then 'ambiguous_situs' else 'no_situs_match' end link_basis
  from p left join u_city u on u.addr=p.address and u.city=p.city and not p.street_only
         left join u_notown n2 on n2.addr=p.address and p.street_only""")
c.sql(f"copy linked to '{OUT}/full_linked.parquet'")
summary = c.sql("""select jur, count(*) permits, count(*) filter (where acct is not null) linked, count(distinct acct) properties,
   count(*) filter (where link_basis='ambiguous_situs') ambiguous, count(*) filter (where link_basis='no_situs_match') unmatched
   from linked group by 1 order by 1""").fetchall()
for s in summary:
    print(s)
json.dump([dict(zip(["jur", "permits", "linked", "properties", "ambiguous", "unmatched"], s)) for s in summary],
          open(f"{OUT}/full_link_summary.json", "w"), indent=1)
