"""Normalize captured permits (Dallas delta, Irving ArcGIS, EnerGov details) into one
table with source request provenance, then link each to a DCAD account by official
parcel number (EnerGov MainParcelNumber) or by exact unique situs-address match."""
import json, glob, os, re, duckdb, datetime
WD = os.environ["DALLAS_WORKDIR"]
CAP = f"{WD}/captures/permits"

def norm(s):
    s = (s or "").upper()
    s = re.sub(r"[^A-Z0-9 ]", " ", s)
    return re.sub(r"\s+", " ", s).strip()

def city_base(s):
    return norm(re.sub(r"\(DALLAS CO\)", "", s or ""))

def iso(d):
    return d[:10] if d else None

rows = []
# Dallas delta (Socrata) -------------------------------------------------------
rec = json.loads(open(f"{CAP}/dallas-city-delta/receipts.jsonl").readline())
pub = set(r[0] for r in duckdb.sql(f"select permit_number from '{WD}/published/permit_property_improvement.parquet'").fetchall())
for r in json.load(open(f"{CAP}/dallas-city-delta/nov2026.json")):
    m, d, y = r["issued_date"].split("/")
    issued = f"20{y}-{m}-{d}"
    if r["permit_number"] in pub or issued < "2026-11-15":
        continue
    rows.append(dict(jur="dallas", permit_number=r["permit_number"], permit_type=r.get("permit_type"), work_class=None,
        status=None, issue_date=issued, apply_date=None, final_date=None, description=r.get("work_description"),
        address=norm(r.get("street_address")), city="DALLAS", parcel=None,
        req=dict(method="GET", url=rec["url"], multiValueQueryString={k: [str(v)] for k, v in rec["params"].items()})))

# Irving (ArcGIS feature service pages) -----------------------------------------
for line in open(f"{CAP}/irving/receipts.jsonl"):
    rc = json.loads(line)
    f = rc.get("saved") or ""
    if "__page" not in f:
        continue
    d = json.load(open(f"{CAP}/irving/{f}"))
    for ft in d.get("features", []):
        a = ft["attributes"]
        ts = a.get("Issued_Date") or a.get("IssueDate") or a.get("Issue_Date")
        issued = datetime.datetime.utcfromtimestamp(ts / 1000).strftime("%Y-%m-%d") if isinstance(ts, (int, float)) else None
        num = a.get("Permit__") or a.get("Permit_Number") or a.get("PermitNumber") or a.get("Permit_No")
        addr = (a.get("Address") or a.get("Site_Address") or "").split(",")[0]
        rows.append(dict(jur="irving", permit_number=str(num) if num else None, permit_type=a.get("Permit_Type") or a.get("Designation"),
            work_class=a.get("Designation"), status=None, issue_date=issued, apply_date=None, final_date=None,
            description=a.get("Project_Description"), address=norm(addr), city="IRVING", parcel=None,
            req=dict(method="GET", url=rc["url"], multiValueQueryString={k: [str(v)] for k, v in rc["params"].items()})))

# EnerGov details ---------------------------------------------------------------
ENERGOV = {"mesquite": "mesquite", "coppell": "coppell", "cedar-hill": "cedar-hill-tx", "desoto": "desoto-tx",
           "duncanville": "duncanville-tx", "grand-prairie": "grand-prairie-energov", "farmers-branch": "farmers-branch-energov"}
for jur, d in ENERGOV.items():
    for line in open(f"{CAP}/{d}/receipts.jsonl"):
        rc = json.loads(line)
        if not rc["url"].endswith("/permits/permitdetail") or rc.get("http_status") != 200:
            continue
        fn = rc.get("saved") or rc.get("file")
        p = f"{CAP}/{d}/{fn}"
        if not fn or not os.path.exists(p):
            continue
        r = json.load(open(p)); r = r.get("Result", r)
        if not r or not r.get("PermitNumber"):
            continue
        mai = r.get("MainAddressInfo") or {}
        addr = " ".join(x for x in [mai.get("AddressLine1"), mai.get("PreDirection"), mai.get("AddressLine2"), mai.get("StreetType"), mai.get("PostDirection")] if x)
        rows.append(dict(jur=jur, permit_number=r["PermitNumber"], permit_type=r.get("PermitType"), work_class=r.get("WorkClassName"),
            status=r.get("PermitStatus"), issue_date=iso(r.get("IssueDate")), apply_date=iso(r.get("ApplyDate")),
            final_date=iso(r.get("FinalizeDate")), description=r.get("Description"), address=norm(addr),
            city=norm(mai.get("City")), parcel=(r.get("MainParcelNumber") or "").strip() or None,
            req=dict(method="POST", url=rc["url"], json=rc["params"], headers={"content-type": "application/json"})))

os.makedirs(f"{WD}/work/permits", exist_ok=True)
with open(f"{WD}/work/permits/normalized.jsonl", "w") as f:
    for r in rows:
        f.write(json.dumps(r) + "\n")

# Link -------------------------------------------------------------------------
c = duckdb.connect()
c.create_function("norm", norm, return_type="VARCHAR")
c.create_function("city_base", city_base, return_type="VARCHAR")
c.sql(f"""create table situs as select ACCOUNT_NUM acct, norm(trim(STREET_NUM)||' '||coalesce(trim(STREET_HALF_NUM),'')||' '||trim(FULL_STREET_NAME)) addr,
          city_base(PROPERTY_CITY) city from '{WD}/work/dcad/info_2026cur.parquet' where DIVISION_CD<>'BPP'""")
c.sql("create table uniq as select addr, city, any_value(acct) acct, count(*) n from situs group by all")
c.sql(f"create table p as select * from read_json('{WD}/work/permits/normalized.jsonl', format='newline_delimited', columns={{jur:'VARCHAR',permit_number:'VARCHAR',permit_type:'VARCHAR',work_class:'VARCHAR',status:'VARCHAR',issue_date:'VARCHAR',apply_date:'VARCHAR',final_date:'VARCHAR',description:'VARCHAR',address:'VARCHAR',city:'VARCHAR',parcel:'VARCHAR',req:'JSON'}})")
c.sql("""create table linked as select p.*,
   case when p.parcel is not null and p.parcel in (select acct from situs) then p.parcel
        when u.n=1 then u.acct end as acct,
   case when p.parcel is not null and p.parcel in (select acct from situs) then 'dcad_account'
        when u.n=1 then 'exact_unique_situs' when u.n>1 then 'ambiguous_situs' else 'no_situs_match' end as link_basis
   from p left join uniq u on u.addr=p.address and u.city=p.city""")
c.sql(f"copy linked to '{WD}/work/permits/linked.parquet'")
for r in c.sql("select jur, count(*), count(distinct permit_number), count(*) filter (where acct is not null), list(distinct link_basis) from linked group by 1 order by 1").fetchall():
    print(r)
