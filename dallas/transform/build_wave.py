"""Wave-2 property_improvement build for Dallas County, TX (derived from build_full.py).

Rebuilds every property of the CURRENT published property_improvement archive (Atlas PR #182)
from its CLI-exported tables, byte-identical (each entity re-encoded must hash to its
published cid; wave-1 delta entities carry explicit nulls, tried as a second variant), and
appends the linked wave-2 permits from work/wave2/linked.parquet.

Original docstring of build_full.py follows.


Rebuilds every published property from the published CLI-exported tables (each entity is
re-encoded and its DAG-JSON CID must equal the published `cid`; the seed root CID must equal
the published seed root, so property CIDs are unchanged), then appends the deltas:
  county group  : DCAD certified 2022-2025 tax rows, 2026 DCTO levies (complete-coverage
                  accounts only), prior DCAD deed-transfer dates (valid dates only)
  permit group  : City of Dallas delta, Irving, Grand Prairie legacy, Farmers Branch open data,
                  Dallas County unincorporated PDFs (linked permits only)
Output: one ZIP per property under work/full/{county,property_improvement}/ (flat output
contract inside). Resumable: a batch whose done-marker exists is skipped.

Usage: build_full.py <group> [--limit-props N] [--only-cids file]
"""
import json, os, sys, zipfile, collections, time, argparse
import duckdb
sys.path.insert(0, os.path.dirname(__file__))
import published_lib as P
import dagjson

WD = P.WD
ap = argparse.ArgumentParser()
ap.add_argument("group", choices=["property_improvement"])
ap.add_argument("--batch", type=int, default=20000)
ap.add_argument("--only", default=None, help="file of property_cids to build (test mode)")
ap.add_argument("--out", default=None)
args = ap.parse_args()
G = args.group
WAVE = os.environ.get("WAVE", "wave2")
# wave N builds on the published tables of wave N-1 (BASE_PI_TABLES) and appends work/<WAVE>/linked.parquet
BASE_PI_TABLES = os.environ.get("BASE_PI_TABLES", f"{WD}/out/full/dallas-property_improvement-tables")
OUT = args.out or f"{WD}/work/{WAVE}/{G}"
os.makedirs(OUT, exist_ok=True); os.makedirs(f"{OUT}/.done", exist_ok=True)
TBL = f"{WD}/published/tables"
SNAP = "2026-11-26"
c = duckdb.connect()
c.sql("SET threads=2"); c.sql("SET memory_limit='4GB'")  # 18 GB laptop shared with other sessions

# ----------------------------------------------------------------- key-presence rules from fetched blocks
rules = json.load(open(f"{WD}/work/key_rules.json"))   # class -> {"always": [...], "sometimes": [...]}


def schema_props(cls):
    sc = P.schema(P.MANIFEST[cls]["ipfsCid"])
    props = dict(sc.get("properties", {}))
    for comb in ("oneOf", "anyOf", "allOf"):
        for sub in sc.get(comb, []):
            props.update(sub.get("properties", {}))
    return props


SCH = {}


def to_entity(cls, row):
    if cls not in SCH:
        SCH[cls] = schema_props(cls)
    sp = SCH[cls]; r = rules.get(cls, {"always": [], "sometimes": []})
    always = set(r["always"]); sometimes = set(r["sometimes"])
    obj = {}
    for k, v in row.items():
        if k in ("cid", "property_cid", "data_group_cid"):
            continue
        t = sp.get(k, {}).get("type")
        ts = t if isinstance(t, list) else [t]
        if v is not None:
            if isinstance(v, str) and ("object" in ts or "array" in ts) and "string" not in ts:
                v = json.loads(v)
            elif isinstance(v, float) and ("integer" in ts or ("number" in ts and v.is_integer())):
                v = int(v)
        if v is None and k not in always:
            if k in sometimes or k not in always:
                continue
        obj[k] = v
    return obj


W1_KEYS = ["application_received_date", "completion_date", "contractor_type", "improvement_action", "improvement_status",
           "improvement_type", "permit_close_date", "permit_issue_date", "permit_number", "permit_required",
           "request_identifier", "source_http_request"]


def cid_ok(obj, cid, row=None):
    if dagjson.cid(obj) == cid:
        return obj
    if row is not None and "permit_required" in row:
        alt = {k: obj.get(k, row.get(k)) for k in W1_KEYS}
        if isinstance(alt.get("source_http_request"), str):
            alt["source_http_request"] = json.loads(alt["source_http_request"])
        if dagjson.cid(alt) == cid:
            return alt
    # float repr variant (e.g. 2.3e-05 vs 2.3e-5)
    for cls_ in (FloatRepr, FloatJS):
        alt = {k: (cls_(v) if isinstance(v, float) else v) for k, v in obj.items()}
        if dagjson.cid(alt) == cid:
            return alt
    return None


class FloatRepr(float):
    pass


class FloatJS(float):
    pass


def _js(v):
    from decimal import Decimal
    a = abs(v)
    if a != 0 and (a < 1e-6 or a >= 1e21):
        return repr(v).replace("e-0", "e-").replace("e+", "e+")
    return format(Decimal(repr(v)), "f")


_orig = dagjson._enc
def _enc2(v):
    if isinstance(v, FloatJS):
        return _js(float(v))
    if isinstance(v, FloatRepr):
        s = repr(float(v))
        if "e-0" in s:
            s = s.replace("e-0", "e-")
        return s
    return _orig(v)
dagjson._enc = _enc2


def tables_for(d):
    idx = {}
    for t in os.listdir(d):
        if os.path.isdir(f"{d}/{t}"):
            idx[t] = sorted(f"{d}/{t}/{f}" for f in os.listdir(f"{d}/{t}") if f.endswith(".parquet"))
    return idx


CT = tables_for(f"{WD}/out/full/dallas-county-tables")
schema_cid = P.COUNTY_SCHEMA if G == "county" else P.PI_SCHEMA
# Schema keys the output files are written under. Published tables are read with the keys they were
# exported with (P.*); a lexicon bump only adds enum values, so content and CIDs stay the same and the
# new keys can be set here (Atlas requires the latest manifest for updated archives since atlas#223).
OUT_SEED_SCHEMA = os.environ.get("OUT_SEED_SCHEMA", P.SEED_SCHEMA)
OUT_PI_SCHEMA = os.environ.get("OUT_PI_SCHEMA", P.PI_SCHEMA)
rels_schema = P.schema(schema_cid)["properties"]["relationships"]["properties"]
GROUP_RELS = [k for k in rels_schema if k in CT] if G == "county" else ["property_has_property_improvement"]
PT = tables_for(BASE_PI_TABLES)

# ----------------------------------------------------------------- property universe
c.sql(f"""create table props as select pr.property_cid, pr."{P.SEED_SCHEMA}" seed_root, pr."{P.COUNTY_SCHEMA}" county_root,
  p.request_identifier acct, p.cid prop_entity_cid
  from read_parquet({CT['properties']}) pr join read_parquet({CT['property']}) p using(property_cid)""")
if G == "property_improvement":
    # key of the PI root column in BASE_PI_TABLES: the old key for tables exported before atlas#223,
    # the new one (OUT_PI_SCHEMA of that wave) for wave 4 and later
    BASE_PI_KEY = os.environ.get("BASE_PI_KEY", P.PI_SCHEMA)
    c.sql(f"""create table pi_props as select pr.property_cid, pr."{BASE_PI_KEY}" pi_root from read_parquet({PT['properties']}) pr""")
    c.sql(f"create table newp as select * from '{WD}/work/{WAVE}/linked.parquet' where acct is not null and dup is null and exclude is null")
    c.sql("""create table universe as select distinct property_cid from (select property_cid from pi_props union all
             select p.property_cid from props p join newp n on n.acct=p.acct)""")
else:
    c.sql("create table universe as select property_cid from props")
if args.only:
    c.sql(f"create table onlyc as select column0 property_cid from read_csv('{args.only}', header=false)")
    c.sql("delete from universe where property_cid not in (select property_cid from onlyc)")
allp = [r[0] for r in c.sql("select property_cid from universe order by property_cid").fetchall()]
print(G, "properties", len(allp), flush=True)

# ----------------------------------------------------------------- delta sources (county)
if G == "county":
    CERT = {2022: "DCAD2022_CERTIFIED_07252022.ZIP", 2023: "DCAD2023_CERTIFIED_07252023.zip",
            2024: "DCAD2024_CERTIFIED_07252024.zip", 2025: "DCAD2025_CERTIFIED_07242025.zip",
            2026: "DCAD2026_CERTIFIED_07232026.zip"}
    def dcad_req(f):
        return {"method": "GET", "url": "https://www.dallascad.org/ViewPDFs.aspx",
                "multiValueQueryString": {"id": [f"\\\\DCAD.ORG\\WEB\\WEBDATA\\WEBFORMS\\DATA PRODUCTS\\{f}"], "type": ["3"]}}
    c.sql(f"""create table dtax as select * from (
        {' union all '.join(f"select {y} y, * from '{WD}/work/dcad/val_{y}c.parquet'" for y in (2022, 2023, 2024, 2025))})""")
    c.sql(f"create table levy as select acct, levy from '{WD}/work/tax/trw_levy.parquet' where complete")
    c.sql(f"""create table prior as select acct, cast(d as varchar) d, min(yr) yr from (
        select ACCOUNT_NUM acct, cast(APPRAISAL_YR as int) yr, try_strptime(DEED_TXFR_DATE,'%m/%d/%Y')::date d from read_parquet('{WD}/work/dcad/info_202*c.parquet')
        where DIVISION_CD<>'BPP') where d between date '1800-01-01' and date '{SNAP}' group by 1,2""")
    c.sql(f"create table pubsale as select property_cid, ownership_transfer_date from read_parquet({CT['sales_history']})")

    def num(v):
        try:
            x = float(v)
        except (TypeError, ValueError):
            return None
        return int(x) if x.is_integer() else x

    def tax_entity(y, v, acct):
        tot, cap = num(v["TOT_VAL"]), num(v["HMSTD_CAP_VAL"])
        ag = num(v["AG_USE_VAL"])
        o = {"city_taxable_value_amount": num(v["CITY_TAXABLE_VAL"]), "college_taxable_value_amount": num(v["COLLEGE_TAXABLE_VAL"]),
             "county_taxable_value_amount": num(v["COUNTY_TAXABLE_VAL"]), "hospital_taxable_value_amount": num(v["HOSPITAL_TAXABLE_VAL"]),
             "monthly_tax_amount": None, "period_end_date": None, "period_start_date": None,
             "property_assessed_value_amount": tot, "property_building_amount": num(v["IMPR_VAL"]),
             "property_land_amount": num(v["LAND_VAL"]), "property_market_value_amount": tot,
             "property_taxable_value_amount": num(v["COUNTY_TAXABLE_VAL"]), "request_identifier": acct,
             "school_taxable_value_amount": num(v["ISD_TAXABLE_VAL"]), "source_http_request": dcad_req(CERT[y]),
             "special_district_taxable_value_amount": num(v["SPECIAL_DIST_TAXABLE_VAL"]), "tax_year": y, "yearly_tax_amount": None}
        if ag:
            o["agricultural_valuation_amount"] = ag
        if tot is not None and cap is not None and tot - cap > 0:
            o["homestead_cap_loss_amount"] = tot - cap
        return {k: v for k, v in o.items() if v is not None or k in ("monthly_tax_amount", "period_end_date", "period_start_date", "yearly_tax_amount")}

# permit entity (same rules as the pilot)
sys.argv = [sys.argv[0]]
from build_pilot_rules import classify, STATUS  # noqa: E402
from wave_rules import classify2, status2  # noqa: E402


def permit_entity(r):
    t, a = classify2(r["permit_type"], r["work_class"], r.get("description"))
    st = status2(r["status"])
    done = st == "Completed"
    req = json.loads(r["req"]) if isinstance(r["req"], str) else r["req"]
    return {"application_received_date": r["apply_date"], "completion_date": r["final_date"] if done else None,
            "contractor_type": None, "improvement_action": a, "improvement_status": st, "improvement_type": t,
            "permit_close_date": r["final_date"] if done else None, "permit_issue_date": r["issue_date"],
            "permit_number": r["permit_number"], "permit_required": True, "request_identifier": r["permit_number"],
            "source_http_request": req}


# ----------------------------------------------------------------- batch loop
def rows_by_prop(sql):
    d = collections.defaultdict(list)
    cur = c.execute(sql)
    cols = [x[0] for x in cur.description]
    while True:
        chunk = cur.fetchmany(50000)
        if not chunk:
            break
        for t in chunk:
            r = dict(zip(cols, t)); d[r["property_cid"]].append(r)
    return d


stats = collections.Counter()
mismatch = open(f"{OUT}/.mismatch.txt", "a")
t0 = time.time()
ent_tables = {}   # class -> table key in CT/PT
for b in range(0, len(allp), args.batch):
    batch = allp[b:b + args.batch]
    marker = f"{OUT}/.done/{b:07d}"
    if os.path.exists(marker):
        continue
    c.sql("create or replace temp table bt as select unnest(?) property_cid", params=[batch])
    pinfo = {r[0]: r for r in c.execute("select property_cid, seed_root, county_root, acct, prop_entity_cid from props where property_cid in (select property_cid from bt)").fetchall()}
    # entities + relationships of the published group
    src = CT if G == "county" else PT
    ents = collections.defaultdict(dict)   # property_cid -> cid -> (cls, obj)
    rels = collections.defaultdict(lambda: collections.defaultdict(list))
    rel_keys = list(GROUP_RELS) + (["address_has_parcel"] if G == "county" else [])
    needed_classes = set()
    for key in rel_keys:
        if key not in src:
            continue
        sch = P.SEED_SCHEMA if key == "address_has_parcel" else schema_cid
        (fc, tc), _ = P.rel_classes(sch, key)
        needed_classes |= {fc, tc}
        for r in c.execute(f"select property_cid, from_cid, to_cid from read_parquet({src[key]}) where property_cid in (select property_cid from bt)").fetchall():
            rels[r[0]][key].append((r[1], r[2], fc, tc))
    for cls in needed_classes:
        tk = cls if cls in src else None
        if tk is None:
            continue
        for pc, rows in rows_by_prop(f"select * from read_parquet({src[tk]}) where property_cid in (select property_cid from bt)").items():
            for r in rows:
                if r["cid"] in ents[pc]:
                    continue
                o = to_entity(cls, r)
                ok = cid_ok(o, r["cid"], r if cls == "property_improvement" else None)
                if ok is None:
                    stats["entity_cid_mismatch"] += 1; mismatch.write(f"{pc}\t{cls}\t{r['cid']}\n")
                    ents[pc][r["cid"]] = (cls, o)
                else:
                    ents[pc][r["cid"]] = (cls, ok)
    if G == "property_improvement":
        # property entity for new permit properties comes from the county property table
        for pc, rows in rows_by_prop(f"select * from read_parquet({CT['property']}) where property_cid in (select property_cid from bt)").items():
            r = rows[0]; o = to_entity("property", r); ok = cid_ok(o, r["cid"])
            ents[pc].setdefault(r["cid"], ("property", ok or o))
        # seed entities from the county tables (address / parcel)
        for cls in ("address", "parcel"):
            for pc, rows in rows_by_prop(f"select * from read_parquet({CT[cls]}) where property_cid in (select property_cid from bt)").items():
                for r in rows:
                    if r["cid"] not in ents[pc]:
                        o = to_entity(cls, r); ents[pc][r["cid"]] = (cls, cid_ok(o, r["cid"]) or o)
        for r in c.execute(f"select property_cid, from_cid, to_cid from read_parquet({CT['address_has_parcel']}) where property_cid in (select property_cid from bt)").fetchall():
            rels[r[0]]["address_has_parcel"].append((r[1], r[2], "address", "parcel"))
        newperm = rows_by_prop("select p.property_cid, n.* from newp n join props p on p.acct=n.acct where p.property_cid in (select property_cid from bt)")
    else:
        dt = rows_by_prop("select p.property_cid, d.* from dtax d join props p on p.acct=d.ACCOUNT_NUM where p.property_cid in (select property_cid from bt)")
        lv = {r[0]: r[1] for r in c.execute("select p.property_cid, l.levy from levy l join props p on p.acct=l.acct where p.property_cid in (select property_cid from bt)").fetchall()}
        pr = rows_by_prop("select p.property_cid, x.* from prior x join props p on p.acct=x.acct where p.property_cid in (select property_cid from bt)")
        ps = {r[0]: r[1] for r in c.execute("select property_cid, ownership_transfer_date from pubsale where property_cid in (select property_cid from bt)").fetchall()}

    for pc in batch:
        info = pinfo.get(pc)
        if info is None:
            stats["no_county_property"] += 1; continue
        _, seed_root, _, acct, prop_cid = info
        files, cid2f, cnt = {}, {}, collections.Counter()

        def ent(cid, cls, obj):
            if cid in cid2f:
                return cid2f[cid]
            cnt[cls] += 1; n = f"{cls}_{cnt[cls]}.json"; files[n] = obj; cid2f[cid] = n; return n

        def rel(key, f, t, i):
            n = f"relationship_{key}_{i}.json"; files[n] = {"from": {"/": "./" + f}, "to": {"/": "./" + t}}; return {"/": "./" + n}

        E = ents[pc]
        missing = False
        grp = {}
        for key, lst in rels[pc].items():
            out = []
            for i, (fc_, tc_, fcls, tcls) in enumerate(lst):
                if fc_ not in E or tc_ not in E:
                    missing = True; continue
                out.append(rel(key, ent(fc_, *E[fc_]), ent(tc_, *E[tc_]), i))
            if key == "address_has_parcel":
                seed_rel = out[0] if out else None
                continue
            is_arr = "items" in (P.schema(schema_cid)["properties"]["relationships"]["properties"][key])
            grp[key] = out if is_arr else (out[0] if out else None)
        if missing or not rels[pc].get("address_has_parcel"):
            stats["missing_entity"] += 1; mismatch.write(f"{pc}\tmissing\t-\n"); continue
        # seed root must hash to the published seed root (property CID unchanged)
        a_cid, p_cid, _, _ = rels[pc]["address_has_parcel"][0]
        seed_obj = {"label": "Seed", "relationships": {"address_has_parcel": {"/": dagjson.cid({"from": {"/": a_cid}, "to": {"/": p_cid}})}}}
        if dagjson.cid(seed_obj) != seed_root:
            stats["seed_mismatch"] += 1; mismatch.write(f"{pc}\tseed\t{seed_root}\n")
        files[OUT_SEED_SCHEMA + ".json"] = {"label": "Seed", "relationships": {"address_has_parcel": seed_rel}}

        if G == "county":
            pf = ent(prop_cid, *E[prop_cid])
            taxes = grp.setdefault("property_has_tax", [])
            if pc in lv:
                for name, obj in list(files.items()):
                    if name.startswith("tax_") and obj.get("tax_year") == 2026:
                        o = dict(obj); o["yearly_tax_amount"] = round(lv[pc], 2); files[name] = o; stats["levy_2026"] += 1
            for v in sorted(dt.get(pc, []), key=lambda r: r["y"]):
                te = tax_entity(int(v["y"]), v, acct)
                cnt["tax"] += 1; n = f"tax_{cnt['tax']}.json"; files[n] = te
                taxes.append(rel("property_has_tax", pf, n, len(taxes))); stats["tax_prior"] += 1
            sales = grp.setdefault("property_has_sales_history", [])
            for x in sorted(pr.get(pc, []), key=lambda r: r["d"]):
                if x["d"] == ps.get(pc):
                    continue
                cnt["sales_history"] += 1; n = f"sales_history_{cnt['sales_history']}.json"
                files[n] = {"ownership_transfer_date": x["d"], "request_identifier": acct, "source_http_request": dcad_req(CERT[int(x["yr"])])}
                sales.append(rel("property_has_sales_history", pf, n, len(sales))); stats["sales_prior"] += 1
            files[P.COUNTY_SCHEMA + ".json"] = {"label": "County", "relationships": {k: v for k, v in grp.items() if v not in (None, [])}}
        else:
            lst = grp.setdefault("property_has_property_improvement", [])
            stats["published_permits"] += len(lst)
            if lst:
                pf = files[lst[0]["/"][2:]]["from"]["/"][2:]
            else:
                pf = ent(prop_cid, *E[prop_cid])
            for r in newperm.get(pc, []):
                cnt["property_improvement"] += 1; n = f"property_improvement_{cnt['property_improvement']}.json"
                files[n] = permit_entity(r)
                lst.append(rel("property_has_property_improvement", pf, n, len(lst))); stats["new_permits"] += 1
            files[OUT_PI_SCHEMA + ".json"] = {"label": "Property Improvement", "relationships": {"property_has_property_improvement": lst}}

        with zipfile.ZipFile(f"{OUT}/{acct}.zip", "w", zipfile.ZIP_DEFLATED) as z:
            for n, o in files.items():
                z.writestr(f"{acct}/{n}", json.dumps(o, ensure_ascii=False, sort_keys=True))
        stats["properties_written"] += 1
    open(marker, "w").write(json.dumps(dict(stats)))
    mismatch.flush()
    print(f"batch {b} done {time.time()-t0:.0f}s {dict(stats)}", flush=True)

json.dump(dict(stats), open(f"{OUT}/.stats.json", "w"), indent=1)
print("finished", dict(stats), flush=True)
