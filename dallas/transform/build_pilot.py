"""Stage-1 pilot builder for Dallas County, TX (delta-only mining).

County group  : published county records (reconstructed byte-for-byte from the published
                Atlas archive) + delta from DCAD certified rolls 2022-2025 (prior tax years),
                prior DCAD deed-transfer dates, Dallas County Tax Office TRW levies (when the
                account's every taxing unit is collected by DCTO), and accounts new in the
                DCAD 2027 working roll.
Permit group  : published permit records + new permits (City of Dallas delta, Irving,
                EnerGov cities), each linked to a DCAD account.

Writes per-property directories (flat output contract) under work/pilot/{county,property_improvement}.
"""
import json, os, sys, shutil, re, duckdb
sys.path.insert(0, os.path.dirname(__file__))
import published_lib as P

WD = P.WD
OUT = f"{WD}/work/pilot"
SNAPSHOT = "2026-11-26"
c = duckdb.connect()

DCAD_URL = "https://www.dallascad.org/ViewPDFs.aspx"
CERT = {2022: "DCAD2022_CERTIFIED_07252022.ZIP", 2023: "DCAD2023_CERTIFIED_07252023.zip",
        2024: "DCAD2024_CERTIFIED_07252024.zip", 2025: "DCAD2025_CERTIFIED_07242025.zip",
        2026: "DCAD2026_CERTIFIED_07232026.zip"}


def dcad_req(fname, folder="DATA PRODUCTS"):
    return {"method": "GET", "url": DCAD_URL,
            "multiValueQueryString": {"id": [f"\\\\DCAD.ORG\\WEB\\WEBDATA\\WEBFORMS\\{folder}\\{fname}"], "type": ["3"]}}


REQ_2027 = dcad_req("DCAD2027_CURRENT.zip", "data products")
TRW_URL = "https://www.dallascounty.org/Assets/uploads/docs/tax/trw/trwfile.761953.zip"


def num(v):
    try:
        return float(v) if v not in (None, "") else None
    except ValueError:
        return None


# ----------------------------------------------------------------------------- inputs
pub_props = c.sql(f"""select p.request_identifier acct, p.property_cid, p.cid prop_cid, pr."{P.COUNTY_SCHEMA}" county_root, pr."{P.SEED_SCHEMA}" seed_root
   from '{WD}/published/county_property.parquet' p join '{WD}/published/county_properties.parquet' pr using(property_cid)""").df().set_index("acct")
pi_props = c.sql(f"""select p.request_identifier acct, pr."{P.PI_SCHEMA}" pi_root from '{WD}/published/permit_pi_property.parquet' p
   join '{WD}/published/permit_pi_properties.parquet' pr using(property_cid)""").df().set_index("acct")
pub_sales = dict(c.sql(f"select request_identifier, ownership_transfer_date from '{WD}/published/county_sales_history.parquet'").fetchall())

TRW = f"{WD}/work/tax/trw_levy.parquet"
have_trw = os.path.exists(TRW)

# ----------------------------------------------------------------------------- pilot selection
linked = c.sql(f"select * from '{WD}/work/permits/linked.parquet' where acct is not null").df()
EXCLUDE = re.compile(r"contractor registration|garage sale|health permit|rental|temporary events|noise|general contractor|batch plant", re.I)
linked = linked[~linked["permit_type"].fillna("").str.contains(EXCLUDE)]
linked = linked.drop_duplicates(["jur", "permit_number"])

permit_pick = []
want = {"dallas": 4, "irving": 3, "coppell": 2, "mesquite": 2, "farmers-branch": 1, "desoto": 1, "cedar-hill": 1,
        "duncanville": 1, "grand-prairie": 1}
for jur, n in want.items():
    df = linked[(linked.jur == jur) & linked.permit_type.notna() & ~linked.permit_type.fillna("").str.contains("Franchise")]
    df = df[df.acct.isin(pub_props.index)]
    if jur == "dallas":  # two on properties that already carry published permits, two without
        a = df[df.acct.isin(pi_props.index)].head(2); b = df[~df.acct.isin(pi_props.index)].head(2)
        df = __import__("pandas").concat([a, b])
    accts = list(dict.fromkeys(df.acct))[:n]
    permit_pick += accts
permit_accts = list(dict.fromkeys(permit_pick))

extra = ["00000572851000000", "00000219169000000", "32258900000010100"]  # source-typo transfer dates (flag only)
prior = c.sql(f"select acct, count(*) n from '{WD}/work/dcad/prior_transfers.parquet' group by 1 having n>=2 order by acct limit 2").fetchall()
extra += [r[0] for r in prior]
new2027 = [r[0] for r in c.sql(f"""select ACCOUNT_NUM from '{WD}/work/dcad/info_2027cur.parquet' where DIVISION_CD<>'BPP'
   and ACCOUNT_NUM not in (select request_identifier from '{WD}/published/county_property.parquet')
   and trim(coalesce(STREET_NUM,''))<>'' order by ACCOUNT_NUM limit 2""").fetchall()]
county_accts = list(dict.fromkeys(permit_accts + extra))

# ----------------------------------------------------------------------------- helpers
VAL_COLS = "ACCOUNT_NUM, IMPR_VAL, LAND_VAL, AG_USE_VAL, TOT_VAL, HMSTD_CAP_VAL, CITY_TAXABLE_VAL, COUNTY_TAXABLE_VAL, ISD_TAXABLE_VAL, HOSPITAL_TAXABLE_VAL, COLLEGE_TAXABLE_VAL, SPECIAL_DIST_TAXABLE_VAL"


def tax_entity(year, v, acct):
    tot, cap = num(v["TOT_VAL"]), num(v["HMSTD_CAP_VAL"])
    ag = num(v["AG_USE_VAL"])
    capl = (tot - cap) if (tot is not None and cap is not None and tot - cap > 0) else None
    return {"agricultural_valuation_amount": ag if ag else None,
            "city_taxable_value_amount": num(v["CITY_TAXABLE_VAL"]),
            "college_taxable_value_amount": num(v["COLLEGE_TAXABLE_VAL"]),
            "county_taxable_value_amount": num(v["COUNTY_TAXABLE_VAL"]),
            "homestead_cap_loss_amount": capl,
            "hospital_taxable_value_amount": num(v["HOSPITAL_TAXABLE_VAL"]),
            "monthly_tax_amount": None, "period_end_date": None, "period_start_date": None,
            "property_assessed_value_amount": tot, "property_building_amount": num(v["IMPR_VAL"]),
            "property_land_amount": num(v["LAND_VAL"]), "property_market_value_amount": tot,
            "property_taxable_value_amount": num(v["COUNTY_TAXABLE_VAL"]),
            "request_identifier": acct, "school_taxable_value_amount": num(v["ISD_TAXABLE_VAL"]),
            "source_http_request": dcad_req(CERT[year]),
            "special_district_taxable_value_amount": num(v["SPECIAL_DIST_TAXABLE_VAL"]),
            "tax_year": year, "yearly_tax_amount": None}


def _drop_nonnullable_none(obj, cls):
    sch = P.schema(P.MANIFEST[cls]["ipfsCid"])["properties"]
    def nullable(k):
        t = sch.get(k, {}).get("type")
        return isinstance(t, list) and "null" in t
    return {k: v for k, v in obj.items() if v is not None or nullable(k)}


def find_property_file(w):
    for name, obj in w.files.items():
        if name.startswith("property_") and "parcel_identifier" in obj:
            return name
    raise KeyError("property entity not found")


TYPE_RULES = [
    (r"solar|photovoltaic", "Solar", None), (r"roof", "Roofing", None), (r"plumb|water heater|sewer", "Plumbing", None),
    (r"electric|meter base|generator", "Electrical", None), (r"mechanic|hvac", "MechanicalHVAC", None),
    (r"gas line|gas test", "GasInstallation", None), (r"pool|spa", "PoolSpaInstallation", None),
    (r"demoli", "Demolition", "Remove"), (r"fence", "Fencing", None), (r"irrigation", "LandscapeIrrigation", None),
    (r"fire", "FireProtectionSystem", None), (r"drive approach|driveway|sidewalk|flatwork|paving", "DrivewayPermit", None),
    (r"window|siding|door", "ExteriorOpeningsAndFinishes", None), (r"right of way|row permit", "RightOfWayPermit", None),
    (r"clearing|grubbing|earthwork|grading", "SiteDevelopment", None), (r"foundation repair", None, "Repair"),
    (r"accessory|patio cover|deck|retaining wall|sign|banner", "GeneralBuilding", None),
    (r"new (single family|construction|commercial)|new$|shell building", None, "New"),
    (r"addition", None, "Addition"), (r"alteration|remodel|renovation|interior finish|foundation only", None, "Alteration"),
]


def classify(ptype, wclass):
    s = " ".join(x for x in [ptype or "", wclass or ""])
    sl = s.lower()
    commercial = "commercial" in sl or "(comm" in sl
    for pat, t, a in TYPE_RULES:
        if re.search(pat, sl):
            if t is None:
                t = "CommercialConstruction" if commercial else "ResidentialConstruction"
            return t, a
    return None, None


STATUS = {"issued": "Permitted", "complete": "Completed", "finaled": "Completed", "closed": "Completed",
          "void": "Cancelled", "cancelled": "Cancelled", "withdrawn": "Cancelled", "expired": "Cancelled",
          "on hold": "OnHold", "stop work order": "OnHold", "in review": "Planned"}


def permit_entity(r):
    r = {k: (None if isinstance(v, float) and v != v else v) for k, v in dict(r).items()}
    t, a = classify(r["permit_type"], r["work_class"])
    st = STATUS.get((r["status"] or "").strip().lower())
    req = json.loads(r["req"]) if isinstance(r["req"], str) else r["req"]
    done = st == "Completed"
    return {"application_received_date": r["apply_date"], "completion_date": r["final_date"] if done else None,
            "contractor_type": None, "improvement_action": a, "improvement_status": st, "improvement_type": t,
            "permit_close_date": r["final_date"] if done else None, "permit_issue_date": r["issue_date"],
            "permit_number": r["permit_number"], "permit_required": True,
            "request_identifier": r["permit_number"], "source_http_request": req}


# ----------------------------------------------------------------------------- property type map for new accounts
TYPE_MAP = {(d, s): (pt, ut, bs) for d, s, pt, ut, bs in c.sql(f"""
  with m as (select v.DIVISION_CD d, v.SPTD_CODE s, p.property_type pt, p.property_usage_type ut, p.build_status bs, count(*) n
    from '{WD}/work/dcad/val_2026cur.parquet' v join '{WD}/published/county_property.parquet' p on p.request_identifier=v.ACCOUNT_NUM group by all)
  select d, s, arg_max(pt, n), arg_max(ut, n), arg_max(bs, n) from m group by all""").fetchall()}


def new_account(w, acct):
    i = c.sql(f"select * from '{WD}/work/dcad/info_2027cur.parquet' where ACCOUNT_NUM='{acct}'").df().iloc[0]
    v = c.sql(f"select * from '{WD}/work/dcad/val_2027cur.parquet' where ACCOUNT_NUM='{acct}'").df().iloc[0]
    city = re.sub(r"\s*\(DALLAS CO\)", "", (i.PROPERTY_CITY or "").strip())
    zipc = (i.PROPERTY_ZIPCODE or "").strip()[:5]
    street = " ".join(x for x in [(i.STREET_NUM or "").strip(), (i.STREET_HALF_NUM or "").strip(), (i.FULL_STREET_NAME or "").strip()] if x)
    addr = {"city_name": city or None, "country_code": "US", "county_name": "Dallas", "municipality_name": city or None,
            "postal_code": zipc or None, "request_identifier": acct, "source_http_request": REQ_2027, "state_code": "TX",
            "unnormalized_address": f"{street}, {city}, TX {zipc}".strip()}
    parcel = {"parcel_identifier": acct, "request_identifier": acct, "source_http_request": REQ_2027}
    pt, ut, bs = TYPE_MAP.get((i.DIVISION_CD, v.SPTD_CODE), (None, None, None))
    legal = "; ".join(x.strip() for x in [i.LEGAL1, i.LEGAL2, i.LEGAL3] if x and x.strip())
    prop = {"build_status": bs, "parcel_identifier": acct, "property_legal_description_text": legal or None,
            "property_type": pt, "property_usage_type": ut, "request_identifier": acct, "source_http_request": REQ_2027}
    fa = w.entity("address", addr); fp = w.entity("parcel", parcel); fpr = w.entity("property", prop)
    seed = {"label": "Seed", "relationships": {"address_has_parcel": {"/": "./" + w.rel("address_has_parcel", fa, fp, 0)}}}
    rels = {"property_has_address": {"/": "./" + w.rel("property_has_address", fpr, fa, 0)},
            "property_has_parcel": [{"/": "./" + w.rel("property_has_parcel", fpr, fp, 0)}]}
    d = (i.DEED_TXFR_DATE or "").strip()
    if d:
        m_, d_, y_ = d.split("/")
        sh = {"ownership_transfer_date": f"{y_}-{m_}-{d_}", "request_identifier": acct, "source_http_request": REQ_2027}
        rels["property_has_sales_history"] = [{"/": "./" + w.rel("property_has_sales_history", fpr, w.entity("sales_history", sh), 0)}]
    return seed, rels, prop


# ----------------------------------------------------------------------------- build
for g in ("county", "property_improvement"):
    shutil.rmtree(f"{OUT}/{g}", ignore_errors=True)
stats = {"county": {}, "property_improvement": {}}
manifest = {"county_accounts": county_accts + new2027, "permit_accounts": permit_accts, "new_2027_accounts": new2027,
            "typo_date_accounts": extra[:3], "trw_used": have_trw}

for acct in county_accts:
    row = pub_props.loc[acct]
    w = P.Writer()
    lbl, srels = P.unpack_group(w, P.SEED_SCHEMA, row.seed_root)
    w.files[P.SEED_SCHEMA + ".json"] = {"label": lbl, "relationships": srels}
    lbl, rels = P.unpack_group(w, P.COUNTY_SCHEMA, row.county_root)
    pf = find_property_file(w)
    s = {"published_tax": len(rels.get("property_has_tax", [])), "published_sales": len(rels.get("property_has_sales_history", []))}
    # prior tax years
    taxes = rels.setdefault("property_has_tax", [])
    for y in (2022, 2023, 2024, 2025):
        v = c.sql(f"select {VAL_COLS} from '{WD}/work/dcad/val_{y}c.parquet' where ACCOUNT_NUM='{acct}'").df()
        if len(v):
            te = _drop_nonnullable_none(tax_entity(y, v.iloc[0], acct), "tax")
            taxes.append({"/": "./" + w.rel("property_has_tax", pf, w.entity("tax", te), len(taxes))})
    # levies from the Dallas County Tax Office TRW (only when DCTO collects every unit of the account)
    s["levies"] = 0
    if have_trw:
        for yr, levy, complete in c.sql(f"select year, levy, complete from '{TRW}' where acct='{acct}'").fetchall():
            if not complete:
                continue
            for name, obj in list(w.files.items()):
                if name.startswith("tax_") and obj.get("tax_year") == yr:
                    obj = dict(obj); obj["yearly_tax_amount"] = round(levy, 2); w.files[name] = obj; s["levies"] += 1
    # prior DCAD deed-transfer dates (valid dates only)
    sales = rels.setdefault("property_has_sales_history", [])
    for (d, yr) in c.sql(f"""select cast(d as varchar), min(yr) from (select ACCOUNT_NUM acct, APPRAISAL_YR yr, try_strptime(DEED_TXFR_DATE,'%m/%d/%Y')::date d
            from read_parquet('{WD}/work/dcad/info_202*c.parquet') where ACCOUNT_NUM='{acct}') where d between date '1800-01-01' and date '{SNAPSHOT}'
            group by 1 order by 1""").fetchall():
        if d == pub_sales.get(acct):
            continue
        sh = {"ownership_transfer_date": d, "request_identifier": acct, "source_http_request": dcad_req(CERT[int(yr)])}
        sales.append({"/": "./" + w.rel("property_has_sales_history", pf, w.entity("sales_history", sh), len(sales))})
    s["new_tax"] = len(taxes) - s["published_tax"]; s["new_sales"] = len(sales) - s["published_sales"]
    w.files[P.COUNTY_SCHEMA + ".json"] = {"label": lbl, "relationships": rels}
    w.write(f"{OUT}/county/{acct}")
    stats["county"][acct] = s

for acct in new2027:
    w = P.Writer()
    seed, rels, _ = new_account(w, acct)
    w.files[P.SEED_SCHEMA + ".json"] = seed
    w.files[P.COUNTY_SCHEMA + ".json"] = {"label": "County", "relationships": rels}
    w.write(f"{OUT}/county/{acct}")
    stats["county"][acct] = {"new_account": True}

for acct in permit_accts:
    row = pub_props.loc[acct]
    w = P.Writer()
    lbl, srels = P.unpack_group(w, P.SEED_SCHEMA, row.seed_root)
    w.files[P.SEED_SCHEMA + ".json"] = {"label": lbl, "relationships": srels}
    if acct in pi_props.index:
        lbl, rels = P.unpack_group(w, P.PI_SCHEMA, pi_props.loc[acct].pi_root)
        pf = find_property_file(w)
    else:
        lbl, rels = "Property Improvement", {"property_has_property_improvement": []}
        prop = P.block(row.county_root)["entities"][row.prop_cid]  # the same property entity the county group carries
        pf = w.entity("property", prop, row.prop_cid)
    lst = rels.setdefault("property_has_property_improvement", [])
    pub_n = len(lst)
    for _, r in linked[linked.acct == acct].iterrows():
        pe = permit_entity(r)
        lst.append({"/": "./" + w.rel("property_has_property_improvement", pf, w.entity("property_improvement", pe), len(lst))})
    w.files[P.PI_SCHEMA + ".json"] = {"label": lbl, "relationships": rels}
    w.write(f"{OUT}/property_improvement/{acct}")
    stats["property_improvement"][acct] = {"published_permits": pub_n, "new_permits": len(lst) - pub_n,
                                           "jurisdictions": sorted(set(linked[linked.acct == acct].jur))}

json.dump({"manifest": manifest, "stats": stats}, open(f"{OUT}/pilot-manifest.json", "w"), indent=1)
print(json.dumps(manifest, indent=1))
for g, d in stats.items():
    print(g, len(d))
    for k, v in d.items():
        print(" ", k, v)
