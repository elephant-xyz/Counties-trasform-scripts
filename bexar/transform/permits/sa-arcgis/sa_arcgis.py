"""San Antonio open data and ArcGIS permits (ROW, Permits_Issued, Demo_Permits) and TCEQ PST installs:
filter, point-in-parcel, address link, class A rule, and staging.
usage: sa_arcgis.py <subcommand> <args>"""
import sys


# ---- row-filter: was filter.py
def cmd_row_filter():
    # SA ROW permits -> issued, non-utility, driveway/sidewalk/service-connection work.
    import sys, re, pandas as pd
    src, out = sys.argv[1:3]
    a = pd.read_csv(src, dtype=str).fillna("")
    a = a[a.STATUS.isin(["Issued", "Issued with LOR", "Issued with LOV", "Closed"])].drop_duplicates("RECORD_ID")
    UTIL = r"SAN ANTONIO WATER|\bSAWS\b|CPS ENERGY|\bCPS\b|AT&T|\bATT\b|GOOGLE FIBER|GFIBER|CHARTER|SPECTRUM|VERIZON|CROWN CASTLE|ZAYO|MCI METRO|EXTENET|UNITE PRIVATE|DALKIA|T-MOBILE|LUMEN|CENTURYLINK|LEVEL 3|GRANDE COMM|ASTOUND|COMCAST|TIME WARNER|COSA STREETS|COSA -|CITY OF SAN ANTONIO|TXDOT|VIA METRO|SPRINT|MOBILITIE|FIBERLIGHT|LOGIX|CROWN|SUMMIT IG|WINDSTREAM|FRONTIER|EVERSTREAM|CONTOUR|TEXTEL|FIBER\b|\bOH\b - |PRONTO SANDBLASTING"
    KEEP = r"DRIVE ?WAY|DRIVE APPROACH|APPROACH|APRON|SIDEWALK|SIDE WALK|CURB CUT|CURB AND GUTTER|CURB & GUTTER|SERVICE CONNECTION|SERVICE LINE|WATER SERVICE|SEWER SERVICE|SEWER LATERAL|LATERAL|WATER TAP|SEWER TAP|\bTAP\b|WATER METER|METER BOX|ADA RAMP|CURB RAMP"
    DROP = r"STREET CUT|MAIN LEAK|MAIN BREAK|GAS LEAK|POLE|AERIAL|FIBER|CONDUIT|BORE|MICROSURFAC|MILL AND OVERLAY|OVERLAY|STRIPING|STREETLIGHT|STREET LIGHT"
    who = (a.BUSINESS_NAME + " | " + a.APPLICANT + " | " + a.APPLICATION_NAME + " | " + a.EMAIL).str.upper()
    txt = (a.APPLICATION_NAME + " | " + a.DESCRIPTION_OF_WORK).str.upper()
    a["utility"] = who.str.contains(UTIL) | a.EMAIL.str.upper().str.contains(r"SAWS\.ORG|CPSENERGY|ATT\.COM|GOOGLE\.COM|CHARTER|VERIZON|SANANTONIO\.GOV")
    a["keep_kw"] = txt.str.contains(KEEP)
    a["drop_kw"] = txt.str.contains(DROP) & ~txt.str.contains(r"DRIVE ?WAY|SIDEWALK|APPROACH")
    k = a[~a.utility & a.keep_kw & ~a.drop_kw].copy()
    k["work"] = k.apply(lambda r: next((w for w, p in [("driveway", r"DRIVE ?WAY|APPROACH|APRON|CURB CUT"), ("sidewalk", r"SIDE ?WALK|RAMP|CURB"), ("service_connection", r".")] if re.search(p, (r.APPLICATION_NAME + " " + r.DESCRIPTION_OF_WORK).upper())), ""), axis=1)
    k.to_csv(out, index=False)
    print("issued", len(a), "non-utility", int((~a.utility).sum()), "kept", len(k), k.work.value_counts().to_dict())
    print(k.BUSINESS_NAME.value_counts().head(15).to_dict())


# ---- row-pip: was pip.py
def cmd_row_pip():
    # Point-in-parcel for ROW permits: X_COORD/Y_COORD (lon/lat) inside exactly one BCAD parcel polygon.
    # usage: python -I sa_arcgis.py row-pip <permits.csv> <c_geom.parquet> <out.csv>
    import sys, json, duckdb, pandas as pd
    from shapely.geometry import Polygon, Point
    from shapely.strtree import STRtree
    src, geom, out = sys.argv[1:4]
    k = pd.read_csv(src, dtype=str).fillna("")
    x = pd.to_numeric(k.X_COORD, errors="coerce"); y = pd.to_numeric(k.Y_COORD, errors="coerce")
    pad = 0.01
    q = f"""select request_identifier, polygon from '{geom}' where polygon is not null"""
    rows = duckdb.sql(q).fetchall()
    ids, polys = [], []
    x0, x1, y0, y1 = x.min() - pad, x.max() + pad, y.min() - pad, y.max() + pad
    for pid, p in rows:
        pts = json.loads(p)
        if len(pts) < 3: continue
        lo, la = pts[0]["longitude"], pts[0]["latitude"]
        if not (x0 <= lo <= x1 and y0 <= la <= y1): continue
        try:
            g = Polygon([(v["longitude"], v["latitude"]) for v in pts])
            if not g.is_valid: g = g.buffer(0)
        except Exception: continue
        ids.append(pid); polys.append(g)
    tree = STRtree(polys)
    res = []
    for i, (xx, yy) in enumerate(zip(x, y)):
        if pd.isna(xx) or pd.isna(yy): res.append(""); continue
        pt = Point(xx, yy)
        hits = sorted({ids[j] for j in tree.query(pt, predicate="within")}) if False else sorted({ids[j] for j in tree.query(pt) if polys[j].contains(pt)})
        res.append(";".join(hits))
    k["pip_ids"] = res
    k[["RECORD_ID", "pip_ids"]].to_csv(out, index=False)
    n = k.pip_ids.str.len() > 0
    print("polygons", len(polys), "points", len(k), "in_one", int((n & ~k.pip_ids.str.contains(";")).sum()), "in_many", int(k.pip_ids.str.contains(";").sum()), "none", int((~n).sum()))


# ---- row-addr-link: was addr_link.py
def cmd_row_addr_link():
    # Memory-light address link: permit LOCATION -> BCAD prop ID via County situs (same normalizer as link_props.py).
    # Then combine with point-in-parcel and check against #199.
    # usage: python -I sa_arcgis.py row-addr-link <kept.csv> <pip.csv> <situs.parquet> <prop199.parquet> <out_dir>
    import sys, re, duckdb, pandas as pd
    sys.argv_ = sys.argv
    src, pipf, situs, p199, out = sys.argv[1:6]
    sys.argv = [sys.argv[0]]
    SUF = {"DRIVE","DR","STREET","ST","ROAD","RD","AVENUE","AVE","LANE","LN","BOULEVARD","BLVD","COURT","CT","CIRCLE","CIR","PLACE","PL","WAY","PARKWAY","PKWY","TRAIL","TRL","LOOP"}
    CITY = r"(SAN ANTONIO|SANANTONIO|CHINA GROVE|BALCONES H[EI]*GHTS|[A-Z ]+)"
    def norm(a):
        a = (a or "").upper().replace(".", " ")
        a = re.sub(r"\b\d{5}(-\d{4})?\s*$", "", a.strip())
        a = re.sub(r"[ ,]+(TX|TEXAS)\s*,?\s*$", "", a.strip())
        if "," in a: a = a.split(",")[0]
        else: a = re.sub(r"\s+(SAN ANTONIO|SANANTONIO|CHINA GROVE|BALCONES HEIGHTS|LEON VALLEY|CONVERSE|LIVE OAK|HELOTES|KIRBY|WINDCREST|SELMA|UNIVERSAL CITY|ALAMO HEIGHTS|CASTLE HILLS|SHAVANO PARK|TERRELL HILLS|OLMOS PARK|SCHERTZ|ELMENDORF|ADKINS|VON ORMY|ATASCOSA|SOMERSET)\s*$", "", a.strip())
        a = re.sub(r"\b(STE|SUITE|UNIT|BLD|BLDG|APT|SP|SPC|SPACE)\s*\S+", " ", a)
        a = re.sub(r"#\s*\S+", " ", a).replace("HIGHWAY", "HWY")
        a = re.sub(r"\b(W|WEST)?\s*(IH|I|INTERSTATE)\s*-?\s*10\b(\s*(W|WEST)\b)?", " W IH 10 ", a)
        t = a.split()
        if not t or not re.fullmatch(r"\d+[A-Z]?", t[0]): return None, None
        rest = t[1:]
        while rest and rest[-1] in SUF: rest = rest[:-1]
        return t[0], " ".join(rest)
    idx = {}
    for pid, ua in duckdb.sql(f"select prop_id, unnormalized_address from '{situs}' where unnormalized_address is not null").fetchall():
        n, b = norm(ua)
        if n and b: idx.setdefault(n, []).append((b, pid))
    have = {r[0] for r in duckdb.sql(f"select distinct request_identifier from '{p199}'").fetchall()}
    def link(a):
        n, b = norm(a)
        if not n or not b: return []
        g = idx.get(n, [])
        m = {p for x, p in g if x == b}
        if not m: m = {p for x, p in g if x.startswith(b) or b.startswith(x)}
        return sorted(m)
    k = pd.read_csv(src, dtype=str).fillna("")
    pip = pd.read_csv(pipf, dtype=str).fillna("").set_index("RECORD_ID")["pip_ids"].to_dict()
    rows = []
    for _, r in k.iterrows():
        A = link(r.LOCATION); P = [p for p in pip.get(r.RECORD_ID, "").split(";") if p]
        if len(A) == 1 and (not P or len(P) > 1 or P == A): pid, rule = A[0], "address_situs" + ("+point_in_parcel" if P == A else "")
        elif len(A) == 1 and len(P) == 1: pid, rule = "", "conflict_address_vs_point"
        elif len(P) == 1 and len(A) != 1: pid, rule = P[0], "point_in_parcel" + ("" if not A else "_address_ambiguous")
        else: pid, rule = "", "ambiguous" if (len(A) > 1 or len(P) > 1) else "unlinked"
        if rule == "point_in_parcel_address_ambiguous" and P[0] not in A: pid, rule = "", "conflict_address_vs_point"
        rows.append({"ap_number": r.RECORD_ID, "bcad_prop_id": pid, "rule": rule, "work": r.work, "status": r.STATUS, "location": r.LOCATION, "in_199": pid in have if pid else ""})
    d = pd.DataFrame(rows)
    d.to_csv(f"{out}/links_all.csv", index=False)
    L = d[d.bcad_prop_id != ""]
    L[["ap_number", "bcad_prop_id", "rule"]].to_csv(f"{out}/links.csv", index=False)
    first = L[L.in_199 == False].drop_duplicates("bcad_prop_id")[["bcad_prop_id"]]
    first.to_csv(f"{out}/first_permit_property_ids.csv", index=False)
    L.drop_duplicates("bcad_prop_id")[["bcad_prop_id"]].to_csv(f"{out}/property_ids.csv", index=False)
    print({"permits": len(d), "rules": d.rule.value_counts().to_dict(), "linked_permits": len(L), "linked_properties": L.bcad_prop_id.nunique(),
           "already_in_199": int(L[L.in_199 == True].bcad_prop_id.nunique()), "first_permit_properties": len(first),
           "first_by_work": L[L.in_199 == False].drop_duplicates("bcad_prop_id").work.value_counts().to_dict()})


# ---- agol-pip-points: was pip_points.py
def cmd_agol_pip_points():
    """Point-in-parcel against maps.bexar.org Parcels/MapServer/0 (PropID, Situs only), one query per distinct AGOL point.
Cache with receipts: <cache.jsonl>, one line per point. Seeds from the builder's pip_partial.jsonl receipts.
usage: sa_arcgis.py agol-pip-points <agol-pages-dir> <permit-list.txt> <cache.jsonl> [seed pip_partial.jsonl]"""
    import glob, hashlib, json, os, sys, time, urllib.parse, urllib.request, datetime
    PG, LIST, CACHE = sys.argv[1:4]; SEED = sys.argv[4] if len(sys.argv) > 4 else None
    URL = "https://maps.bexar.org/arcgis/rest/services/Parcels/MapServer/0/query"
    want = set(open(LIST).read().split())
    pts = set()
    for f in glob.glob(f"{PG}/*.json"):
        for x in json.load(open(f))["features"]:
            a = x["attributes"]
            if (a["Permit_Number"] or "").strip() in want and a["X_COORD"] and a["Y_COORD"]: pts.add((a["X_COORD"], a["Y_COORD"]))
    done = {}
    if os.path.exists(CACHE):
        for l in open(CACHE): r = json.loads(l); done[(r["x"], r["y"])] = r
    o = open(CACHE, "a")
    if SEED:
        for l in open(SEED):
            for r in json.loads(l)["pip"]:
                k = (r["x"], r["y"])
                if k not in done: r["source"] = "builder_pip_partial"; done[k] = r; o.write(json.dumps(r) + "\n")
    todo = sorted(pts - set(done)); print("points", len(pts), "cached", len(pts & set(done)), "todo", len(todo), flush=True)
    for i, (x, y) in enumerate(todo):
        p = {"geometry": f"{x},{y}", "geometryType": "esriGeometryPoint", "inSR": 4326, "spatialRel": "esriSpatialRelIntersects",
             "outFields": "PropID,Situs", "returnGeometry": "false", "f": "json"}
        for a in range(5):
            try:
                resp = urllib.request.urlopen(URL + "?" + urllib.parse.urlencode(p), timeout=60); b = resp.read(); d = json.loads(b)
                if "error" in d: raise ValueError(d["error"])
                break
            except Exception as e: print("retry", x, y, e, flush=True); time.sleep(5 * (a + 1))
        else: raise SystemExit(f"failed {x},{y}")
        o.write(json.dumps({"x": x, "y": y, "url": URL, "params": p, "status": resp.status, "sha256": hashlib.sha256(b).hexdigest(),
                            "fetched_at": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
                            "parcels": [{"PropID": str(int(f["attributes"]["PropID"])) if f["attributes"]["PropID"] else None,
                                         "Situs": " ".join((f["attributes"]["Situs"] or "").split())} for f in d.get("features", [])]}) + "\n"); o.flush()
        if i % 200 == 0: print(i, flush=True)
        time.sleep(0.3)
    print("DONE", flush=True)


# ---- agol-classA: was classA.py
def cmd_agol_classA():
    """COSA AGOL Permits_Issued point-in-parcel + class A rule (adapted from the builder's cosa_agol_classA.py draft).
A permit links when: every AGOL point for it falls in exactly one parcel, all points the same parcel, the parcel is an active
County property (county7 legal has no MERGE/RETIRE/INACTIVE/DELETED); every AGOL address and (when given) the BuildSA printed
address have the same house number + street as that parcel's County situs (addr_norm; zip may differ; a directional the
permit omits is allowed).
usage: sa_arcgis.py agol-classA <mode unlinked|holdout> <out-dir>"""
    import collections, glob, gzip, json, os, re, sys
    import pyarrow.parquet as pq
    S = os.environ.get("COSA_SHARE_DIR", os.path.expandvars("$BEXAR_WORK_DIR/cosa-share"))  # staged inputs
    B = os.path.dirname(S)  # the work dir that holds cosa-share/, cosa-run/ and agol/ (as in the original run)
    sys.path.insert(0, os.path.expandvars("$BEXAR_CONVERT_DIR/tracks/sa-permits/lib"))
    import addr_norm  # noqa: E402
    MODE, OUT = sys.argv[1:3]; os.makedirs(OUT, exist_ok=True)
    DIRS = set(addr_norm.DIR_ABBR)

    def toks(s):
        s = re.sub(r",.*$", "", " ".join(str(s or "").upper().split()))  # AGOL "243 BURKE AVE, City of San Antonio, TX 78225"
        t = addr_norm.norm(s).split() if s else []
        return t if len(t) >= 2 and re.fullmatch(r"\d+[A-Z]?", t[0]) else None

    def same(a, b):  # a = permit address tokens, b = situs tokens
        if not a or not b or a[0] != b[0]: return False
        if a == b: return True
        return not (set(a) & DIRS) and [x for x in a if x not in DIRS] == [x for x in b if x not in DIRS]

    situs = collections.defaultdict(list)
    for l in gzip.open(f"{S}/county7_situs.tsv.gz", "rt"):
        k, z, p, _ = l.rstrip("\n").split("\t"); situs[p].append(k)
    lg = pq.read_table(f"{S}/county7_legal.parquet").to_pydict()
    active = {str(p) for p, l in zip(lg["parcel_identifier"], lg["property_legal_description_text"]) if not re.search(r"MERGE|RETIRE|INACTIVE|DELETED", str(l or "").upper())}
    grp = set(map(str, pq.read_table(f"{S}/pi236_parcel_ids.parquet").column(0).to_pylist()))
    pts = {}
    for f in ("pts.jsonl", "pts_holdout.jsonl"):
        if os.path.exists(f"{B}/cosa-run/{f}"):
            for l in open(f"{B}/cosa-run/{f}"): r = json.loads(l); pts[(r["x"], r["y"])] = r
    ag = collections.defaultdict(list)
    for f in glob.glob(f"{B}/agol/pages/*.json"):
        for x in json.load(open(f))["features"]: ag[(x["attributes"]["Permit_Number"] or "").strip()].append(x["attributes"])

    rows = []  # (permit, buildsa printed key or None, buildsa zip, expected pid or None)
    if MODE == "unlinked":
        for l in open(f"{S}/buildsa_still_unlinked.jsonl"):
            r = json.loads(l)
            if r["permit_number"] in ag: rows.append((r["permit_number"], r.get("key"), r.get("zip"), None))
    else:
        exp = collections.defaultdict(set)
        for r in pq.read_table(f"{S}/pi236_permit_parcel.parquet").to_pylist():
            if r["source_host"] == "aca-prod.accela.com":
                for k in (r["permit_number"], r["request_identifier"]):
                    if k: exp[str(k).strip()].add(str(r["parcel_identifier"]))
        for n, e in sorted(exp.items()):
            if n in ag: rows.append((n, None, None, e))

    c = collections.Counter(); links = []
    for n, key, zp, exp in rows:
        c["rows"] += 1
        pp = sorted({(a["X_COORD"], a["Y_COORD"]) for a in ag[n] if a["X_COORD"] and a["Y_COORD"]})
        if not pp: c["no_point"] += 1; continue
        if any(p not in pts for p in pp): c["point_not_queried"] += 1; continue
        hits = [tuple(sorted({q["PropID"] for q in pts[p]["parcels"] if q["PropID"] and not q["PropID"].startswith("-")})) for p in pp]
        if any(len(h) != 1 for h in hits): c["point_not_in_exactly_one_parcel"] += 1; continue
        if len(set(hits)) != 1: c["points_disagree"] += 1; continue
        pid = hits[0][0]
        if pid not in active: c["parcel_not_active"] += 1; continue
        sit = [t for t in (toks(s) for s in situs[pid]) if t]
        ak = [toks(a["Address"]) for a in ag[n]]
        if MODE == "unlinked":
            bk = toks(key)
            if not bk: c["buildsa_no_numbered_address"] += 1; continue
            if not any(same(bk, s) for s in sit): c["buildsa_address_disagrees_with_parcel"] += 1; continue
        if not all(a and any(same(a, s) for s in sit) for a in ak): c["agol_address_disagrees_with_parcel"] += 1; continue
        c["linked"] += 1
        x = {"ap_number": n, "bcad_prop_id": pid, "rule": "cosa_agol_point_in_parcel_classA", "tag": "cosa_permits_issued_xy",
             "printed_key": key, "printed_zip": zp, "agol_address": sorted({a["Address"] for a in ag[n]}),
             "agol_objectids": sorted(a["OBJECTID"] for a in ag[n]), "situs": situs[pid],
             "points": [{"x": p[0], "y": p[1], "pip_sha256": pts[p]["sha256"]} for p in pp], "first_vs_236": pid not in grp}
        if exp is not None:
            x["published_parcel"] = sorted(exp); x["agree"] = pid in exp; c["agree" if x["agree"] else "disagree"] += 1
        links.append(x)
    rep = {"mode": MODE, "counts": dict(c), "links": len(links), "properties": len({x["bcad_prop_id"] for x in links})}
    if MODE == "unlinked":
        fp = {x["bcad_prop_id"] for x in links if x["first_vs_236"]}
        p7 = set(open(f"{S}/part7_first_permit_props.txt").read().split()); held = set(open(f"{S}/held_first_permit_props.txt").read().split())
        rep.update({"first_vs_236": len(fp), "net_of_part7": len(fp - p7), "net_of_part7_and_held": len(fp - p7 - held)})
    else:
        rep["agreement"] = round(c["agree"] / max(1, c["linked"]), 4)
    with open(f"{OUT}/links.jsonl", "w") as f:
        for x in links: f.write(json.dumps(x) + "\n")
    json.dump(rep, open(f"{OUT}/summary.json", "w"), indent=1); print(json.dumps(rep, indent=1))


# ---- pst-link: was pst_link.py
def cmd_pst_link():
    import os
    """Link Bexar UST installs (data.texas.gov jx8f-z4hu) in months we lack to BCAD by unique number+street with zip agreement."""
    import csv, sys, json, collections, duckdb
    sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "common"))
    from addrmatch import situs_index, match
    W = lambda m: '1999-10' <= m <= '2026-11'
    ours = list(csv.DictReader(open(sys.argv[2])))
    def first(r):
        for k in ('permit_issue_date', 'application_received_date', 'completion_date', 'final_inspection_date', 'permit_close_date'):
            if r[k]: return r[k][:7]
    om = {first(r) for r in ours} - {None}
    pub = {(r['bcad_pid'], r['completion_date']) for r in ours}
    con = duckdb.connect('/tmp/bexar/bx.duckdb', read_only=True)
    idx = situs_index(con)
    cov = {p: (a or b) for p, a, b in con.sql("select pid,in202,inp5 from props").fetchall()}
    out, why = [], collections.Counter()
    for r in csv.DictReader(open(sys.argv[1])):
        d = (r['ust_install_date'] or '')[:10]
        if not W(d[:7]): continue
        if d[:7] in om: why['month_already_covered'] += 1; continue
        pid, rule, c = match(idx, r['facility_address'], (r['facility_zip_code'] or '')[:5])
        if not pid: why[rule] += 1; continue
        z = [x for x in c if x[0] == pid][0][2]
        if z and r['facility_zip_code'][:5] and z != r['facility_zip_code'][:5]: why['zip_disagree'] += 1; continue
        if (pid, d) in pub: why['already_published'] += 1; continue
        out.append(dict(pid=pid, rule=rule, fac=r['pst_facility_number'], tank=r['tank_number'], install=d, status=r['ust_status'],
                        addr=r['facility_address'], city=r['facility_city'], zip=r['facility_zip_code'], name=r['regulated_entity_name'],
                        bcad=[x for x in c if x[0] == pid][0][3], first=not cov.get(pid, False)))
    json.dump(out, open(sys.argv[3], 'w'), indent=1)
    print(len(out), 'tanks', len({(o['fac']) for o in out}), 'facilities', len({o['install'][:7] for o in out}), 'months',
          len({o['pid'] for o in out if o['first']}), 'first-permit props', dict(why))


# ---- stage-demo-pst: was stage_demo_pst.py
def cmd_stage_demo_pst():
    """Stage COSA Demo_Permits linked by the city's PropID (DemolitionLocations layer 1) + address agreement, and
TCEQ UST installs (data.texas.gov jx8f-z4hu) linked by unique situs, as property_improvement candidates."""
    import json, datetime, duckdb, jsonschema, collections
    con = duckdb.connect('/tmp/bexar/bx.duckdb', read_only=True)
    fl = {p: bool(a or b) for p, a, b in con.sql("select pid,in202,inp5 from props").fetchall()}
    sch = json.load(open('/tmp/bexar/pi_class.json')); sch = sch.get('schema', sch)
    V = jsonschema.Draft7Validator(sch)
    def d(s):
        try: return datetime.datetime.strptime(s.split()[0], '%m/%d/%Y').date().isoformat()
        except Exception: return None
    def q(url, oid, off):
        return {'method': 'GET', 'url': url, 'multiValueQueryString': {'f': ['json'], 'orderByFields': [oid], 'outFields': ['*'],
                'resultOffset': [str(off)], 'resultRecordCount': ['2000'], 'returnGeometry': ['false'], 'where': ['1=1']}}
    out = {'demo': [], 'pst': []}
    J = 'https://services.arcgis.com/g1fRTDLeMgspWrYp/arcgis/rest/services/DemolitionLocations/FeatureServer/1/query'
    for r in json.load(open('/tmp/gaps/cosa/demo_propid_ok.json')):
        iss, app = d(r['ISSDTTM']), d(r['APDTTM'])
        if iss and iss[:4] in ('4014', '2105', '2207', '5201'): iss = None
        pi = {'source_http_request': q('https://services.arcgis.com/g1fRTDLeMgspWrYp/arcgis/rest/services/Demo_Permits/FeatureServer/0/query', 'FID', 0),
              'request_identifier': r['APNO'], 'permit_number': r['APNO'], 'improvement_type': 'Demolition', 'improvement_action': 'Remove',
              'improvement_status': None, 'application_received_date': app, 'permit_issue_date': iss, 'completion_date': None,
              'contractor_type': None, 'permit_required': True}
        out['demo'].append({'bcad_prop_id': r['bpid'], 'rule': 'city_propid+situs_number_street_agree', 'first_permit_property': not fl[r['bpid']],
            'source': 'City of San Antonio DSD Demo_Permits (ArcGIS Online); link from DemolitionLocations/1 PropID', 'source_role': 'issuer',
            'link_evidence': {'url': J, 'PropID': r['PropID'], 'layer_situs': r['Situs'], 'bcad_situs': r['baddr']},
            'placeholder_date_suspect': r['ISSDTTM'].strip() == '2/3/2003', 'property_improvement': pi})
    for r in json.load(open('/tmp/gaps/pst/links.json')):
        pi = {'source_http_request': {'method': 'GET', 'url': 'https://data.texas.gov/resource/jx8f-z4hu.csv',
                                      'multiValueQueryString': {'facility_county': ['BEXAR'], 'pst_facility_number': [r['fac']]}},
              'request_identifier': f"tceq-pst-dc:{r['fac']}-{r['tank']}", 'permit_number': None, 'improvement_type': 'GasInstallation',
              'improvement_action': 'New', 'improvement_status': 'Completed', 'application_received_date': None, 'permit_issue_date': None,
              'completion_date': r['install'], 'contractor_type': None, 'permit_required': True}
        out['pst'].append({'bcad_prop_id': r['pid'], 'rule': 'pst_' + r['rule'], 'first_permit_property': r['first'],
            'source': 'TCEQ Petroleum Storage Tank delivery certificates (data.texas.gov jx8f-z4hu)', 'source_role': 'state_secondary',
            'link_evidence': {'facility': r['fac'], 'tank': r['tank'], 'name': r['name'], 'facility_address': f"{r['addr']}, {r['city']} {r['zip']}",
                              'bcad_situs': r['bcad'], 'ust_status': r['status']}, 'property_improvement': pi})
    for k, rows in out.items():
        bad = sum(1 for x in rows if list(V.iter_errors(x['property_improvement'])))
        ids = collections.Counter(x['property_improvement']['request_identifier'] for x in rows)
        with open(f'/tmp/gaps/stage_{k}.jsonl', 'w') as f:
            for x in rows: f.write(json.dumps(x) + '\n')
        print(k, len(rows), 'invalid', bad, 'dup ids', sum(v > 1 for v in ids.values()), 'props', len({x['bcad_prop_id'] for x in rows}),
              'first', len({x['bcad_prop_id'] for x in rows if x['first_permit_property']}))


COMMANDS = {
    'row-filter': cmd_row_filter,
    'row-pip': cmd_row_pip,
    'row-addr-link': cmd_row_addr_link,
    'agol-pip-points': cmd_agol_pip_points,
    'agol-classA': cmd_agol_classA,
    'pst-link': cmd_pst_link,
    'stage-demo-pst': cmd_stage_demo_pst,
}
HELP = {
    'row-filter': 'row-filter <src.csv> <out.csv>: issued, non-utility driveway/sidewalk/service-connection ROW permits',
    'row-pip': 'row-pip <permits.csv> <c_geom.parquet> <out.csv>: point in exactly one parcel',
    'row-addr-link': 'row-addr-link <kept.csv> <pip.csv> <situs.parquet> <prop199.parquet> <out_dir>',
    'pst-link': 'pst-link <...> <ours.csv> ...: TCEQ UST installs in months we lack, linked by unique situs',
    'stage-demo-pst': 'stage-demo-pst: stage COSA Demo_Permits (city PropID + address) and TCEQ UST installs',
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
