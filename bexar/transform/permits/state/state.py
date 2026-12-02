"""Texas statewide sources for Bexar (TDHCA, TWDB, TCEQ PST, RRC, Trinity Glen Rose GCD wells): the address matcher,
shared link rules, parcel index, linkers and stagers.
usage: state.py <subcommand> <args>"""
import sys
import types


def _ns(d):
    """A library section's names as attributes (what `import <section>` gave before)."""
    return types.SimpleNamespace(**{k: v for k, v in d.items() if not k.startswith('__')})


# ---- match (library): was match.py
def _lib_match():
    import os
    """Address -> BCAD situs match. import: load_situs(), match(addr, zip) -> list of (parcel_id, situs_city)."""
    import csv, gzip, re, collections
    SUF = {'ST','STREET','RD','ROAD','DR','DRIVE','AVE','AV','AVENUE','BLVD','LN','LANE','CT','COURT','CIR','CIRCLE','PKWY','HWY','TRL','TRAIL','WAY','PL','PLACE','LOOP','PASS','RUN','XING','CV','PATH','TER','SQ','BND','BEND','PT'}
    DIR = {'N','S','E','W','NE','NW','SE','SW','NORTH','SOUTH','EAST','WEST'}
    def key(addr):
        a = re.sub(r'[^A-Z0-9 ]', ' ', (addr or '').upper())
        a = re.split(r'\b(STE|SUITE|UNIT|BLDG|APT)\b', a)[0]
        t = a.split()
        if not t or not re.fullmatch(r'\d+', t[0]): return None
        num = t[0]; rest = [x for x in t[1:] if x not in DIR and x not in SUF]
        rest = [x for x in rest if not re.fullmatch(r'\d+[A-Z]?', x) or len(rest) == 1] if rest else rest
        if not rest: return None
        return num, ' '.join(rest)
    def load_situs(path=os.path.expandvars('$BEXAR_DATA_DIR/permits-issuers2-tools/situs.csv.gz')):
        byzip = collections.defaultdict(list); byall = collections.defaultdict(list)
        for r in csv.DictReader(gzip.open(path, 'rt')):
            ua = r['unnormalized_address']; parts = [p.strip() for p in ua.split(',')]
            k = key(parts[0]);
            if not k: continue
            city = parts[1] if len(parts) >= 3 else ''
            v = (r['parcel_identifier'], city)
            byzip[(k, r['postal_code'][:5])].append(v); byall[k].append(v)
        return byzip, byall
    def match(idx, addr, zip5=None):
        byzip, byall = idx; k = key(addr)
        if not k: return []
        if zip5 and (k, zip5[:5]) in byzip: return byzip[(k, zip5[:5])]
        v = byall.get(k, [])
        return v if len({c for _, c in v}) == 1 else []   # unambiguous across county only
    return _ns(locals())


match = _lib_match()


# ---- linkcore (library): was linkcore.py
def _lib_linkcore():
    """Shared link rules for state-source records: BCAD situs address linking (session matcher `match` plus guards)
and BCAD owner-name tokens for precision checks.

Address rule: street number + street name key (match.key), first within the record's ZIP ("addr+zip"); only when
the record has no valid ZIP, the same key county-wide if it names one situs city ("addr-countywide"). A link needs
exactly one BCAD parcel. Route numbers and directionals that match.key drops must agree with the situs street.
"""
    import collections, csv, glob, gzip, json, os, re, sys

    M = match

    GENERIC = set("""LLC INC CORP CORPORATION COMPANY LTD LIMITED PARTNERSHIP PARTNERS HOLDINGS GROUP TRUST TRUSTEE
THE AND OF FOR AT IN ON TEXAS SAN ANTONIO BEXAR COUNTY CITY STATE HOMES HOME PROPERTIES PROPERTY DEVELOPMENT
DEVELOPERS INVESTMENTS INVESTMENT INVESTORS MANAGEMENT REAL ESTATE REALTY CONSTRUCTION BUILDERS BUILDING
BUILDINGS SERVICES SERVICE ENTERPRISES VENTURES CAPITAL FUND LAND RANCH UNIT PHASE SUBDIVISION CENTER
CENTRE PARK PLAZA SCHOOL DISTRICT INDEPENDENT FAMILY LIVING REVOCABLE ASSOCIATION ASSN NORTH SOUTH EAST WEST
SUITE OFFICE OFFICES STORE STORES SHOPPING RETAIL COMMERCIAL INDUSTRIAL MEDICAL WAREHOUSE AMERICA AMERICAN
NATIONAL UNITED FIRST BANK CHURCH INTERNATIONAL TENANT FINISH REMODEL RENOVATION ADDITION BUILDOUT""".split())

    SEP = r"\b(STE|SUITE|UNIT|BLDG|APT)\b"
    DIRS = {"N", "S", "E", "W", "NORTH", "SOUTH", "EAST", "WEST", "NE", "NW", "SE", "SW"}


    def toks(s):
        """Distinctive name tokens: >= 4 letters, not a generic business or place word."""
        return {t for t in re.sub(r"[^A-Z ]", " ", (s or "").upper()).split() if len(t) >= 4 and t not in GENERIC}


    def load_names(names_dir):
        """prop_id -> name tokens of every name BCAD holds for it (lib/bcad_names.py output)."""
        out = {}
        for f in glob.glob(os.path.join(names_dir, "*.jsonl")):
            for l in open(f):
                r = json.loads(l)
                out[r["prop_id"]] = set().union(*[toks(n) for n in r["names"]]) if r["names"] else set()
        return out


    def street_numbers(addr):
        """Numbers in the street part after the house number (IH 35, LOOP 1604, FM 78, 'STE 100' cut by M.key)."""
        a = re.sub(r"[^A-Z0-9 ]", " ", (addr or "").upper())
        t = re.split(SEP, a)[0].split()
        return {x for x in t[1:] if re.fullmatch(r"\d+", x)}


    def _dirs(s):
        return set(re.sub(r"[^A-Z ]", " ", s.upper()).split()) & DIRS


    class Parcels:
        """BCAD parcel polygons (parcel_index.parquet) for point-in-parcel links; bbox (x0, y0, x1, y1) limits the load."""

        def __init__(self, pidx_path, bbox=None):
            import numpy as np
            import pyarrow.parquet as pq
            from shapely import STRtree, from_wkt
            par = pq.read_table(pidx_path, columns=["prop_id", "lat", "lon", "jurisdiction", "polygon"]).to_pylist()
            self.jurisdiction = {p["prop_id"]: p["jurisdiction"] for p in par}
            x0, y0, x1, y1 = bbox or (-180, -90, 180, 90)
            near = [p for p in par if p["polygon"] and p["lon"] is not None and x0 <= p["lon"] <= x1 and y0 <= p["lat"] <= y1]
            self.ids = [p["prop_id"] for p in near]
            self.tree = STRtree(from_wkt(np.array([p["polygon"] for p in near], dtype=object)))

        def in_parcel(self, pt):
            """(lon, lat) -> (prop_id, None) when exactly one polygon holds the point, else (None, miss_reason)."""
            from shapely import points
            hit = sorted({self.ids[i] for i in self.tree.query(points([pt])[0], predicate="within")})
            return (hit[0], None) if len(hit) == 1 else (None, "point-in-no-parcel" if not hit else "point-in-several-parcels")


    class Situs:
        def __init__(self, situs_path):
            self.idx = M.load_situs(situs_path)
            self.addr, self.byzip_parcels = {}, collections.defaultdict(list)
            for r in csv.DictReader(gzip.open(situs_path, "rt")):
                self.addr[r["parcel_identifier"]] = r["unnormalized_address"]
                self.byzip_parcels[r["postal_code"][:5]].append(r["parcel_identifier"])

        def link(self, addr, zip5):
            """-> ((prop_id, tier), None) or (None, miss_reason)."""
            k = M.key(addr)
            if not k:
                return None, "no-street-number-or-name"
            res, miss = self._link(zip5, k)
            if res:
                situs_street = self.addr.get(res[0], "").split(",")[0]
                want = street_numbers(addr)
                if want and not want <= street_numbers(situs_street):
                    return None, "route-number-differs"
                dw, dh = _dirs(re.split(SEP, (addr or "").upper())[0]), _dirs(situs_street)
                if dw and dh and not (dw & dh):
                    return None, "directional-differs"
            return res, miss

        def _link(self, zip5, k):
            byzip, byall = self.idx
            if zip5 and (k, zip5[:5]) in byzip:
                tier, v = "addr+zip", byzip[(k, zip5[:5])]
            elif zip5 and re.fullmatch(r"\d{5}", zip5[:5]):
                return None, "no-situs-match-in-zip"
            else:
                v = byall.get(k, [])
                if not v:
                    return None, "no-situs-match"
                if len({c for _, c in v}) != 1:
                    return None, "countywide-key-in-several-cities"
                tier = "addr-countywide"
            pids = sorted({p for p, _ in v})
            if len(pids) != 1:
                return None, "ambiguous-several-parcels"
            return (pids[0], tier), None


    # Jurisdictions where BRIEF.md does not count first permits (issuer permits exist), federal bases and unknown.
    NOT_COUNTED = {"San Antonio", "Converse", "Universal City", "Leon Valley", "Balcones Heights",
                   "Fort Sam Houston", "Lackland AFB", "Randolph AFB", None, ""}


    def summarize(recs, kept, links, status, published, jurisdiction, names, control_ids):
        """Per-source measurement: link counts, first-permit properties against the published group, and name precision
    (a record name token in BCAD's names for the linked parcel, against a random parcel from control_ids).
    Records carry prop_id, date (ISO) and names."""
        import random
        props = {r["prop_id"] for r in links}
        first = props - published
        rec_toks = [set().union(*map(toks, r["names"])) for r in links]
        conf = sum(1 for r, t in zip(links, rec_toks) if t & names.get(r["prop_id"], set()))
        ctl = sum(1 for t in rec_toks if t & names.get(random.choice(control_ids), set()))
        return {"records": len(recs), "with_date": len(kept), "link_status": dict(status), "linked": len(links),
                "linked_properties": len(props), "first_permit_properties": len(first),
                "first_permit_properties_counted_jurisdictions": len({p for p in first if jurisdiction.get(p) not in NOT_COUNTED}),
                "first_permit_by_jurisdiction": dict(collections.Counter(jurisdiction.get(p) or "unknown" for p in first).most_common()),
                "name_confirmed": round(conf / len(links), 3) if links else None,
                "name_control_random_parcel": round(ctl / len(links), 3) if links else None,
                "dates": {"min": min(r["date"] for r in kept), "max": max(r["date"] for r in kept),
                          "linked_on_jan_1": sum(1 for r in links if r["date"].endswith("-01-01")),
                          "linked_since_2000": sum(1 for r in links if r["date"] >= "2000")} if kept else None}
    return _ns(locals())


linkcore = _lib_linkcore()


# ---- parcels: was parcels.py
def cmd_parcels():
    """Parcel index: BCAD prop_id -> County property_cid, polygon centroid, jurisdiction (County LocalJurisdictions
layer, point in polygon on the published parcel polygon's representative point), and whether the published
property_improvement group (Atlas #196) already gives the property a permit.

Usage: state.py parcels <atlas_dir> <cities.geojson> <out.parquet>
"""
    import json
    import sys

    import pyarrow as pa
    import pyarrow.parquet as pq
    from shapely.geometry import Polygon, shape
    from shapely.strtree import STRtree

    atlas, cities_p, out = sys.argv[1:4]
    cities = json.load(open(cities_p))["features"]
    cgeom = [shape(f["geometry"]) for f in cities]
    cname = [f["properties"]["JURIS"].strip() for f in cities]
    tree = STRtree(cgeom)

    par = pq.read_table(f"{atlas}/c_parcel.parquet", columns=["parcel_identifier", "cid", "property_cid"]).to_pylist()
    phg = {r["from_cid"]: r["to_cid"] for r in pq.read_table(f"{atlas}/c_parcel_has_geometry.parquet", columns=["from_cid", "to_cid"]).to_pylist()}
    geo = {r["cid"]: r["polygon"] for r in pq.read_table(f"{atlas}/c_geometry.parquet", columns=["cid", "polygon"]).to_pylist()}
    have = set(pq.read_table(f"{atlas}/pi_parcel.parquet", columns=["parcel_identifier"]).column(0).to_pylist())

    rows = {"prop_id": [], "property_cid": [], "lat": [], "lon": [], "jurisdiction": [], "has_published_permit": [], "polygon": []}
    for r in par:
        pid = r["parcel_identifier"]
        poly = None
        g = geo.get(phg.get(r["cid"]))
        if g:
            pts = json.loads(g)
            if pts and isinstance(pts[0], list):
                pts = pts[0]
            try:
                P = Polygon([(p["longitude"], p["latitude"]) for p in pts])
                if not P.is_valid:
                    P = P.buffer(0)
                poly = P
            except Exception:
                poly = None
        j = None
        lat = lon = None
        if poly is not None and not poly.is_empty:
            c = poly.representative_point()
            lat, lon = c.y, c.x
            hits = [i for i in tree.query(c) if cgeom[i].contains(c)]
            j = cname[hits[0]] if hits else "Outside city layer"
        rows["prop_id"].append(pid)
        rows["property_cid"].append(r["property_cid"])
        rows["lat"].append(lat)
        rows["lon"].append(lon)
        rows["jurisdiction"].append(j or "no-geometry")
        rows["has_published_permit"].append(pid in have)
        rows["polygon"].append(poly.wkt if poly is not None and not poly.is_empty else None)
    pq.write_table(pa.table(rows), out)
    import collections
    print(len(rows["prop_id"]), collections.Counter(rows["jurisdiction"]).most_common(40))


# ---- link: was link.py
def cmd_link():
    """Parse each state-permits source, decide eligibility, link eligible records to BCAD properties and run
precision checks.

Link rule (session matcher, the `match` section above, unchanged): street number + street name key, first within the
record's ZIP ("addr+zip"); only when that misses, the same key county-wide if it names one situs city
("addr-countywide"). A link needs exactly one BCAD parcel; a key on several parcels (units, duplicates) is
"ambiguous" and not linked.

Precision (owner name): a link is name-confirmed when a distinctive token (>= 4 letters, not a generic
business/place word) of a record name (TDLR owner/facility; TCEQ regulated entity and principal) is in a
name BCAD holds for the parcel (2026 owner, UDI owners, DBA, every deed grantor/grantee). Control: the
same record against a random parcel in the same ZIP. Reported over all links and a 300-link random sample.

Usage: state.py link <state_permits_dir> <situs.csv.gz> <parcel_index.parquet> <bcad_names_dir> <out_dir>
"""
    import collections, csv, glob, gzip, html, json, os, random, re, sys

    LC = linkcore
    toks = linkcore.toks
    import pyarrow.parquet as pq  # noqa: E402

    SP, SITUS, PIDX, NAMES, OUT = sys.argv[1:6]
    os.makedirs(OUT, exist_ok=True)
    GAP_EXCLUDED = {"San Antonio", "Converse", "Universal City", "Leon Valley", "Balcones Heights"}
    FED = {"Fort Sam Houston", "Lackland AFB", "Randolph AFB"}


    # ---------------- reference data
    SITUS_IX = LC.Situs(SITUS)
    link = SITUS_IX.link
    byzip_parcels = SITUS_IX.byzip_parcels
    pidx = pq.read_table(PIDX, columns=["prop_id", "property_cid", "jurisdiction", "has_published_permit"]).to_pylist()
    PAR = {r["prop_id"]: r for r in pidx}
    NAME = LC.load_names(NAMES)


    # ---------------- sources
    def iso(s):
        s = (s or "").strip()
        m = re.match(r"(\d{4})-(\d{2})-(\d{2})", s)
        if m and m.group(1) not in ("0001", "1800", "3000"):
            return m.group(0)
        m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})$", s)
        return f"{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}" if m else None


    def receipt(path):
        return json.load(open(path + ".receipt.json"))


    def central_registry(fname, source):
        rc = receipt(os.path.join(SP, "countywide/tceq-central-registry", fname))
        by = collections.OrderedDict()
        for r in csv.DictReader(open(os.path.join(SP, "countywide/tceq-central-registry", fname))):
            k = r["additional_id_text"] or r["ref_num_txt"]
            e = by.setdefault(k, {"source": source, "record_id": k, "rows": [], "names": set()})
            e["rows"].append(r)
            e["names"] |= {r["reg_ent_name"], r["princ_name"], r["princ_legal_name"]}
        out = []
        for k, e in by.items():
            r = e["rows"][0]
            a, z = r["re_phys_loc_addr_line_1"], r["re_phys_loc_addr_zip"]
            if not a and r["ai_phys_loc_addr_line_1"]:
                a, z = r["ai_phys_loc_addr_line_1"], (r["ai_phys_loc_addr_zip_full"] or "")[:5]
            out.append({**e, "address": a, "zip": z, "city": r["re_phys_loc_city"] or r["ai_phys_loc_city"],
                        "status": r["additional_id_status"], "regulated_entity": r["ref_num_txt"],
                        "site_name": r["reg_ent_name"], "industry": r["indus_type_cd_name"],
                        "source_http_request": rc["source_http_request"], "receipt_sha256": rc["sha256"],
                        "location_desc": r["re_phys_loc_desc"] or r["ai_phys_loc_desc"]})
        return out


    def tdlr():
        D = os.path.join(SP, "countywide/tdlr-tabs")
        listed = {}
        for f in glob.glob(os.path.join(D, "list/*.json")):
            for x in json.load(open(f)).get("data") or []:
                listed[x["ProjectNumber"]] = x
        out = []
        for f in sorted(glob.glob(os.path.join(D, "detail/*.html"))):
            rc = receipt(f)
            s = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", open(f, errors="ignore").read())))
            g = lambda lab, nxt: (re.search(re.escape(lab) + r":\s*(.*?)\s*" + nxt, s) or [None, None])[1]
            num = os.path.basename(f)[:-5]
            loc = g("Location Address", "Location County")
            z = re.search(r"(\d{5})(?:-\d{4})?\s*$", loc or "")
            street = re.split(r",?\s+[A-Za-z .]+,\s*TX", loc or "", flags=re.I)[0]
            rec = {"source": "tdlr_tabs", "record_id": num, "address": street, "zip": z.group(1) if z else None,
                   "location_address": loc, "registration_date": iso(g("Registration Date", "https")),
                   "project_name": g("Project Name", "Project Number"), "facility": g("Facility Name", "Location Address"),
                   "start_date": iso(g("Start Date", "Completion Date")), "completion_date_est": iso(g("Completion Date", "Estimated Cost")),
                   "estimated_cost": g("Estimated Cost", "Type of Work"), "type_of_work": g("Type of Work", "Type of Funds"),
                   "funds": g("Type of Funds", "Scope of Work"), "scope": (g("Scope of Work", "(?:Square Footage|Are the|Current Status)") or "")[:300],
                   "status": g("Current Status", "PERSON FILING FORM"), "owner": g("Owner Name", "Owner Address"),
                   "source_http_request": rc["source_http_request"], "receipt_sha256": rc["sha256"], "listed": num in listed}
            rec["names"] = {rec["owner"], rec["facility"]}
            out.append(rec)
        return out, len(listed)


    def wqgp():
        p = os.path.join(SP, "countywide/tceq-wq-general-permits/bexar.csv")
        return [{"source": "tceq_wqgp", "record_id": r["permit_no"], "program_area": r["program_area"]} for r in csv.DictReader(open(p))]


    def agol(sub):
        out = []
        for f in sorted(glob.glob(os.path.join(SP, "unincorporated-bexar/bexar-fm-agol", sub, "page-*.json"))):
            if f.endswith(".receipt.json"):
                continue
            out += [ft["attributes"] for ft in json.load(open(f)).get("features", [])]
        return out


    # ---------------- eligibility (see ELIGIBILITY in the report)
    TXR15_OK = {"ACTIVE", "EXPIRED", "CANCELLED"}          # coverage was granted (cancelled = terminated by NOT)
    EAPP_OK = {"ACTIVE", "EXPIRED", "CANCELLED", "INACTIVE"}
    TDLR_BAD = re.compile(r"cancel|withdraw|void|inactive", re.I)
    # NAICS 2371xx water/sewer/power/pipeline lines, 237210 land subdivision, 2373xx highways/streets/bridges,
    # 2211xx power generation/transmission, 4861/4862 pipelines.
    LINEAR = re.compile(r"^(2371\d\d|237210|2373\d\d|2211\d\d|486[12]\d\d)\b")
    LINEAR_NAME = re.compile(r"\bTXDOT\b|DEPARTMENT OF TRANSPORTATION|\bCSJ\b|\bPIPELINE\b|TRANSMISSION LINE|\bSUBDIVISION\b|\bUNIT \d|\bPHASE \d", re.I)

    recs = {}
    recs["tceq_txr15"] = central_registry("bexar_storm_txr15.csv", "tceq_txr15")
    recs["tceq_eapp"] = central_registry("bexar_eapp.csv", "tceq_eapp")
    recs["tdlr_tabs"], tdlr_listed = tdlr()
    inelig = {
        "tceq_ossf": (sum(1 for _ in csv.DictReader(open(os.path.join(SP, "countywide/tceq-central-registry/bexar_ossf.csv")))),
                      "Program OSSFOL: rows are individual OSSF registrants with no site address (10 of 1,213 have one) - a license/registration of a person, not a permit for work on a property"),
        "tceq_wqgp": (len(wqgp()), "Industrial stormwater (TXR05 MSGP, TXRNE no-exposure) and wastewater (TXG1/TXG3) general-permit coverages: authorizations to operate/discharge at a facility, not improvement work"),
        "fm_fireworks": (len(agol("firework-stands")), "Seasonal operational permits to sell fireworks from a temporary stand (vendor, stand count, district): no construction, alteration or installation on the parcel, mostly roadside leased lots; no property_improvement improvement_type fits"),
        "fm_occupancies": (len(agol("fm-occupancies")), "Fire Marshal pre-incident occupancy inventory (occupancy type, alarm/key locations): an inspection/pre-plan record of a business, not a permit; page 00000 says exceededTransferLimit so the capture is also incomplete"),
    }

    report = {"sources": {}, "ineligible_sources": {k: {"records": n, "reason": why} for k, (n, why) in inelig.items()}}
    links_all = []
    random.seed(20261127)
    for src, rs in recs.items():
        st = collections.Counter()
        for r in rs:
            why = None
            if src == "tceq_txr15" and r["status"] not in TXR15_OK:
                why = f"status {r['status'] or 'blank'} (coverage not granted)"
            elif src in ("tceq_txr15", "tceq_eapp") and LINEAR.search(r.get("industry") or ""):
                why = "linear or area-wide project (roads, utility lines, pipelines, land subdivision): not work on one parcel"
            elif src in ("tceq_txr15", "tceq_eapp") and any(LINEAR_NAME.search(n or "") for n in r["names"]):
                why = "linear or area-wide project (roads, utility lines, pipelines, land subdivision): not work on one parcel"
            if src == "tceq_eapp" and r["status"] not in EAPP_OK:
                why = f"status {r['status'] or 'blank'} (plan not approved)"
            if src == "tdlr_tabs" and r["status"] and TDLR_BAD.search(r["status"]):
                why = f"status {r['status']}"
            r["eligible"] = why is None
            r["ineligible_reason"] = why
            st["records"] += 1
            if why:
                st["ineligible:" + why] += 1
                continue
            st["eligible"] += 1
            res, miss = link(r["address"] or "", r.get("zip"))
            if not res:
                r["unlinked"] = miss
                st["unlinked:" + miss] += 1
                continue
            pid, tier = res
            p = PAR.get(pid)
            r.update(prop_id=pid, tier=tier, jurisdiction=p["jurisdiction"] if p else "not-in-county-group",
                     property_cid=p["property_cid"] if p else None, has_published_permit=bool(p and p["has_published_permit"]))
            st["linked"] += 1
            st["linked_" + tier] += 1
            rt = set().union(*[toks(n) for n in r["names"] if n])
            r["name_confirmed"] = bool(rt & NAME.get(pid, set()))
            ctl = random.choice(byzip_parcels.get((r.get("zip") or "")[:5]) or [pid])
            r["control_confirmed"] = bool(rt & NAME.get(ctl, set()))
            links_all.append(r)
        report["sources"][src] = dict(st)

    # precision per source and tier
    for src in recs:
        L = [r for r in links_all if r["source"] == src]
        samp = random.sample(L, min(300, len(L)))
        def rate(xs, k):
            return round(sum(x[k] for x in xs) / len(xs), 4) if xs else None
        report["sources"][src]["precision"] = {
            "all_links": {"n": len(L), "name_confirmed": rate(L, "name_confirmed"), "control_random_parcel_same_zip": rate(L, "control_confirmed")},
            "sample_300": {"n": len(samp), "name_confirmed": rate(samp, "name_confirmed"), "control": rate(samp, "control_confirmed")},
            "by_tier": {t: {"n": len(x), "name_confirmed": rate(x, "name_confirmed"), "control": rate(x, "control_confirmed")}
                        for t in ("addr+zip", "addr-countywide") for x in [[r for r in L if r["tier"] == t]]},
        }
        with open(os.path.join(OUT, f"sample300-{src}.csv"), "w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["record_id", "address", "zip", "prop_id", "tier", "jurisdiction", "record_names", "name_confirmed", "control_confirmed"])
            for r in samp:
                w.writerow([r["record_id"], r["address"], r.get("zip"), r["prop_id"], r["tier"], r["jurisdiction"],
                            " | ".join(sorted(n for n in r["names"] if n)), r["name_confirmed"], r["control_confirmed"]])
    report["tdlr_listed_projects"] = tdlr_listed

    # ---------------- staging decision and first permits
    # Secondary records are staged only for jurisdictions whose issuer portal is not minable (unincorporated Bexar and
    # the 23 gap cities); San Antonio, Converse, Universal City, Leon Valley and Balcones Heights have their own
    # permits in hand. Federal bases, parcels outside the city layer or without published geometry, and parcels not in
    # the published County group are not staged.
    def unstaged(r):
        j = r["jurisdiction"]
        if j in GAP_EXCLUDED:
            return "jurisdiction-has-issuer-permits"
        if j in FED:
            return "federal"
        if j in ("no-geometry", "Outside city layer"):
            return "jurisdiction-unknown"
        if j == "not-in-county-group":
            return "not-in-published-county-group"
        return None


    union_first = set()
    union_by_j = collections.Counter()
    for src in recs:
        L = [r for r in links_all if r["source"] == src]
        why = collections.Counter()
        staged = []
        for r in L:
            u = unstaged(r)
            r["staged"] = u is None
            r["not_staged_reason"] = u
            if u:
                why[u] += 1
            else:
                staged.append(r)
        props = {r["prop_id"] for r in staged}
        first = {r["prop_id"] for r in staged if not r["has_published_permit"]}
        union_first |= first
        report["sources"][src]["staging"] = {
            "links_staged": len(staged), "links_not_staged": dict(why), "properties_staged": len(props),
            "properties_already_with_published_permit": len(props - first),
            "first_permit_properties": len(first),
            "first_permit_by_jurisdiction": dict(collections.Counter(PAR[p]["jurisdiction"] for p in first).most_common()),
            "precision_staged": {"n": len(staged),
                                 "name_confirmed": round(sum(r["name_confirmed"] for r in staged) / len(staged), 4) if staged else None,
                                 "control": round(sum(r["control_confirmed"] for r in staged) / len(staged), 4) if staged else None},
        }
    report["first_permit_properties_union"] = len(union_first)
    report["first_permit_union_by_jurisdiction"] = dict(collections.Counter(PAR[p]["jurisdiction"] for p in union_first).most_common())
    with gzip.open(os.path.join(OUT, "records.jsonl.gz"), "wt") as fh:
        for src, rs in recs.items():
            for r in rs:
                fh.write(json.dumps({k: (sorted(x for x in v if x) if isinstance(v, set) else v) for k, v in r.items() if k != "rows"}) + "\n")
    json.dump(report, open(os.path.join(OUT, "link-report.json"), "w"), indent=1)
    print(json.dumps(report, indent=1))


# ---- rrc-pst: was rrc_pst.py
def cmd_rrc_pst():
    """Measure two state sources for Bexar as property-improvement candidates: RRC drilling permits (daf804 permit
master + RRC Bexar well layer for coordinates) and TCEQ PST registrations (PARIS facility, UST, AST and
construction-notification extracts; TCEQ PST GIS points for coordinates).

Link: a record with coordinates links to the BCAD parcel whose polygon contains the point; a record without
coordinates links by situs address (linkcore.Situs). Kept: records with an install, permit-issue or approval date.
First-permit properties: linked properties not in the published property_improvement group (#202 parcel table).

Usage: state.py rrc-pst <raw_dir> <situs.csv.gz> <parcel_index.parquet> <bcad_names_dir> <pi_parcel.parquet> <out_dir>
"""
    import collections, csv, gzip, json, os, random, re, sys

    LC = linkcore
    import pyarrow.parquet as pq  # noqa: E402
    import shapefile  # noqa: E402

    RAW, SITUS, PIDX, NAMES, PI, OUT = sys.argv[1:7]
    os.makedirs(OUT, exist_ok=True)
    random.seed(202)
    NOT_COUNTED = LC.NOT_COUNTED


    def ymd(s):
        """YYYYMMDD (RRC) -> ISO date, or None."""
        return f"{s[:4]}-{s[4:6]}-{s[6:]}" if re.fullmatch(r"(19|20)\d{6}", s or "") and s[4:6] != "00" and s[6:] != "00" else None


    def mdy(s):
        """MM/DD/YYYY (TCEQ) -> ISO date, or None."""
        m = re.fullmatch(r"(\d{2})/(\d{2})/((?:19|20)\d{2})", (s or "").strip())
        return f"{m.group(3)}-{m.group(1)}-{m.group(2)}" if m else None


    def cut(line, a, b):
        """1-based inclusive columns, as the record layouts give them."""
        return line[a - 1:b].strip()


    # ---------------- RRC
    def rrc_records():
        wells = {}
        for rec in shapefile.Reader(os.path.join(RAW, "rrc/well029/well029s")).iterRecords():
            wells.setdefault(rec["API"], []).append((rec["LONG83"], rec["LAT83"]))
        by = {}
        for line in gzip.open(os.path.join(RAW, "rrc/daf804.txt.gz"), "rt", encoding="latin-1"):
            if line[:2] != "02" or cut(line, 12, 14) != "029":
                continue
            r = {"permit_no": cut(line, 3, 9).lstrip("0"), "seq": int(cut(line, 10, 11) or 0), "lease": cut(line, 15, 46),
                 "well_no": cut(line, 49, 54), "operator_no": cut(line, 60, 65), "type_app": cut(line, 66, 67),
                 "received": ymd(cut(line, 122, 129)), "issued": ymd(cut(line, 130, 137)), "spud": ymd(cut(line, 154, 161)),
                 "cancelled": ymd(cut(line, 187, 194)), "cancel_reason": cut(line, 195, 224), "api": cut(line, 503, 510)}
            # One row per permit: the lowest sequence number is the latest amendment (they count down from 99).
            if r["permit_no"] not in by or r["seq"] < by[r["permit_no"]]["seq"]:
                by[r["permit_no"]] = r
        for r in by.values():
            pts = sorted(set(wells.get(r["api"], []))) if r["api"].strip("0") else []
            r["coords"] = pts[0] if len(pts) == 1 else None
            r["coord_note"] = "one-surface-location" if len(pts) == 1 else ("no-well-location" if not pts else "several-surface-locations")
            r["date"] = r["issued"]
            r["names"] = [r["lease"]]
            r["id"] = f"RRC-W1-{r['permit_no']}"
        return list(by.values())


    # ---------------- TCEQ PST
    def lines(name):
        return open(os.path.join(RAW, "pst", name), encoding="latin-1", newline="").read().splitlines()


    def pst_records():
        fac = {}
        for l in lines("pst_fac.txt"):
            if cut(l, 553, 587).upper() != "BEXAR":
                continue
            fac[cut(l, 1, 8)] = {"fac_pk": cut(l, 1, 8), "fac_id": cut(l, 24, 29).lstrip("0"), "name": cut(l, 30, 89),
                                 "type": cut(l, 90, 119), "status": cut(l, 130, 159), "begin": mdy(cut(l, 120, 129)),
                                 "addr": cut(l, 171, 220), "city": cut(l, 221, 250), "zip": cut(l, 253, 257)}
        gis = {}
        for a in json.load(open(os.path.join(RAW, "pstgis/bexar-env.json"))):
            if a.get("FAC_ID") and a.get("lat_dd") and a.get("long_dd"):
                gis.setdefault(str(a["FAC_ID"]), set()).add((a["long_dd"], a["lat_dd"]))
        recs = []
        for kind, fname, inst, reg, st in (("UST", "pst_ust.txt", (35, 44), (45, 54), (63, 92)),
                                           ("AST", "pst_ast.txt", (34, 43), (44, 53), (54, 83))):
            for l in lines(fname):
                f = fac.get(cut(l, 9, 16))
                if not f:
                    continue
                recs.append({"kind": kind, "id": f"PST-{kind}-{cut(l, 1, 8)}", "fac": f, "tank_id": cut(l, 23, 32),
                             "install": mdy(cut(l, *inst)), "registered": mdy(cut(l, *reg)), "status": cut(l, *st)})
        flags = ["UST Improvement", "UST Installation", "UST Removal", "UST Repair", "UST Return to Service",
                 "UST Replacement", "UST Abandonment", "UST Stage I", "AST Installation", "AST Stage I"]
        for l in lines("pst_const_notif.txt"):
            f = fac.get(cut(l, 9, 16))
            if not f:
                continue
            recs.append({"kind": "NOC", "id": f"PST-NOC-{cut(l, 1, 8)}", "fac": f, "received": mdy(cut(l, 23, 32)),
                         "scheduled": mdy(cut(l, 33, 42)), "work": [n for i, n in enumerate(flags) if l[42 + i:43 + i] == "Y"],
                         "desc": cut(l, 594, 843)})
        for r in recs:
            f = r["fac"]
            pts = sorted(gis.get(f["fac_id"], ()))
            r["coords"] = pts[0] if len(pts) == 1 else None
            r["coord_note"] = "tceq-gis-point" if len(pts) == 1 else ("no-gis-point" if not pts else "several-gis-points")
            # Kept date: tank installation, else the construction notification's scheduled or received date.
            r["date"] = r.get("install") or r.get("scheduled") or r.get("received")
            r["names"] = [f["name"]]
        return recs, fac


    # ---------------- linking
    def main():
        rrc = rrc_records()
        pst, fac = pst_records()
        allpts = [r["coords"] for r in rrc + pst if r["coords"]]
        x0, x1 = min(p[0] for p in allpts) - 0.01, max(p[0] for p in allpts) + 0.01
        y0, y1 = min(p[1] for p in allpts) - 0.01, max(p[1] for p in allpts) + 0.01
        geo = LC.Parcels(PIDX, (x0, y0, x1, y1))
        JUR, ids, in_parcel = geo.jurisdiction, geo.ids, geo.in_parcel
        situs = LC.Situs(SITUS)
        names = LC.load_names(NAMES)
        published = set(pq.read_table(PI, columns=["parcel_identifier"]).column(0).to_pylist())

        def link(r):
            if r["coords"]:
                pid, miss = in_parcel(r["coords"])
                return (pid, "point-in-parcel" if pid else None, miss)
            a = r["fac"] if "fac" in r else None
            if not a:
                return (None, None, r["coord_note"])  # RRC has no situs address to fall back to
            res, miss = situs.link(a["addr"], a["zip"])
            return (res[0], res[1], None) if res else (None, None, miss)

        report = {}
        samples = {}
        for src, recs in (("rrc_drilling_permits", rrc), ("tceq_pst", pst)):
            kept = [r for r in recs if r["date"]]
            st = collections.Counter()
            links = []
            for r in kept:
                pid, how, miss = link(r)
                r["prop_id"], r["how"], r["miss"] = pid, how, miss
                st[how or f"unlinked:{miss}"] += 1
                if pid:
                    links.append(r)
                # Cross-check for PST: where a GIS point and an address both exist, do they name the same parcel?
                if src == "tceq_pst" and r["coords"]:
                    res, _ = situs.link(r["fac"]["addr"], r["fac"]["zip"])
                    r["addr_pid"] = res[0] if res else None
            rep = LC.summarize(recs, kept, links, st, published, JUR, names, ids)
            if src == "rrc_drilling_permits":
                rep["permits_bexar"] = len(recs)
                rep["coord_note"] = dict(collections.Counter(r["coord_note"] for r in recs))
                rep["type_app"] = dict(collections.Counter(r["type_app"] for r in kept).most_common())
                rep["cancelled_with_date"] = sum(1 for r in kept if r["cancelled"])
                rep["spud_reported"] = sum(1 for r in kept if r["spud"])
            else:
                rep["facilities_bexar"] = len(fac)
                rep["by_kind"] = {k: {"records": sum(1 for r in recs if r["kind"] == k), "with_date": sum(1 for r in kept if r["kind"] == k),
                                      "linked": sum(1 for r in links if r["kind"] == k)} for k in ("UST", "AST", "NOC")}
                both = [r for r in kept if r["coords"] and r.get("addr_pid") and r["prop_id"]]
                rep["gis_vs_address_same_parcel"] = {"n": len(both), "same": sum(1 for r in both if r["addr_pid"] == r["prop_id"])}
                rep["facility_types_linked"] = dict(collections.Counter(r["fac"]["type"] for r in links).most_common(12))
            report[src] = rep
            # 15 links per source for hand review, one per facility/permit.
            uniq = list({(r.get("fac") or {}).get("fac_pk") or r["id"]: r for r in links}.values())
            samples[src] = random.sample(uniq, min(15, len(uniq)))
            with gzip.open(os.path.join(OUT, f"{src}-links.jsonl.gz"), "wt") as f:
                for r in links:
                    f.write(json.dumps({k: v for k, v in r.items() if k != "addr_pid"}, default=str) + "\n")
        with open(os.path.join(OUT, "review30.jsonl"), "w") as f:
            for src, rs in samples.items():
                for r in rs:
                    f.write(json.dumps({"source": src, "id": r["id"], "prop_id": r["prop_id"], "how": r["how"],
                                        "record": {k: v for k, v in r.items() if k not in ("names",)},
                                        "bcad_situs": situs.addr.get(r["prop_id"]), "jurisdiction": JUR.get(r["prop_id"]),
                                        "published_permit": r["prop_id"] in published}, default=str) + "\n")
        json.dump(report, open(os.path.join(OUT, "rrc-pst-report.json"), "w"), indent=1)
        print(json.dumps(report, indent=1))


    main()


# ---- tgr-wells: was tgr_wells.py
def cmd_tgr_wells():
    """Measure Trinity Glen Rose GCD (north Bexar) well permits as property-improvement records.

Source: the district's public well layer (Halff, TGRGCD_PROD_PUBLIC/MapServer/0, "All Wells"), paged JSON in <raw_dir>.
The district permits well drilling, modification and plugging (Ch. 36; created 2001, regulates wells completed after
2002-09-01). Kept, one record per permitted work:
  - drill: CompletionDate (else DrillingStartDate) on or after 2002-09-01, not an existing-well registration,
    ownership transfer or permit amendment;
  - plug: PluggingDate on or after 2002-09-01.
Link: well point inside one BCAD parcel; the district's ParcelId and the situs address are cross-checks.
Overlap with TWDB: a drill record whose StateWellReport is a published TWDB well report (request_identifier
TWDB-<tracking no.> in #202's property_improvement table).

Usage: state.py tgr-wells <raw_dir> <situs.csv.gz> <parcel_index.parquet> <bcad_names_dir> <pi_parcel.parquet>
       <pi_property_improvement.parquet> <out_dir>
"""
    import collections, datetime, glob, json, os, random, sys

    LC = linkcore
    import pyarrow.parquet as pq  # noqa: E402

    RAW, SITUS, PIDX, NAMES, PI, PI_REC, OUT = sys.argv[1:8]
    os.makedirs(OUT, exist_ok=True)
    random.seed(202)
    ERA = "2002-09-01"
    NOT_PERMITTED = {"Registration-Existing", "Ownership Transfer", "Permit Amendment"}


    def day(ms):
        return datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc).date().isoformat() if ms else None


    wells = [f["attributes"] for p in sorted(glob.glob(os.path.join(RAW, "p*.json"))) for f in json.load(open(p))["features"]]
    twdb = {r.split("-", 1)[1] for r in pq.read_table(PI_REC, columns=["request_identifier"]).column(0).to_pylist()
            if r and r.startswith("TWDB-")}
    recs = []
    for w in wells:
        if w["County"] != "Bexar":
            continue
        app = (w["ApplicationType"] or "").strip()
        base = {"well_id": w["Id"], "district_id": w["DistrictId"], "app_type": app, "well_status": w["WellStatus"],
                "well_use": w["WellUse"], "address": w["Address"], "district_parcel": w["ParcelId"], "owner": w["Owner"],
                "state_well_report": w["StateWellReport"], "plugging_report": w["PluggingReport"], "driller": w["Driller"],
                "coords": (w["Longitude"], w["Latitude"]) if w["Latitude"] and w["Longitude"] else None,
                "names": [w["Owner"] or "", w["LandOwner"] or ""]}
        drilled = day(w["CompletionDate"]) or day(w["DrillingStartDate"])
        recs.append(dict(base, id=f"TGR-DRILL-{w['DistrictId'] or w['Id']}", work="drill",
                         date=drilled if drilled and drilled >= ERA and app not in NOT_PERMITTED else None,
                         completed=bool(w["CompletionDate"]), raw_date=drilled))
        if w["PluggingDate"]:
            plugged = day(w["PluggingDate"])
            recs.append(dict(base, id=f"TGR-PLUG-{w['DistrictId'] or w['Id']}", work="plug",
                             date=plugged if plugged >= ERA else None, completed=True, raw_date=plugged))

    xs = [r["coords"] for r in recs if r["coords"]]
    geo = LC.Parcels(PIDX, (min(x for x, _ in xs) - .01, min(y for _, y in xs) - .01, max(x for x, _ in xs) + .01, max(y for _, y in xs) + .01))
    situs = LC.Situs(SITUS)
    names = LC.load_names(NAMES)
    published = set(pq.read_table(PI, columns=["parcel_identifier"]).column(0).to_pylist())
    kept = [r for r in recs if r["date"]]
    st, links = collections.Counter(), []
    for r in kept:
        pid, miss = geo.in_parcel(r["coords"]) if r["coords"] else (None, "no-coordinates")
        r["prop_id"], r["how"] = pid, "point-in-parcel" if pid else None
        st[r["how"] or f"unlinked:{miss}"] += 1
        if pid:
            links.append(r)
            res, _ = situs.link(r["address"] or "", None)
            r["addr_pid"] = res[0] if res else None
        r["in_twdb"] = r["work"] == "drill" and r["state_well_report"] is not None and str(r["state_well_report"]) in twdb

    rep = LC.summarize(recs, kept, links, st, published, geo.jurisdiction, names, geo.ids)
    rep["bexar_wells"] = sum(1 for w in wells if w["County"] == "Bexar")
    rep["by_work"] = {k: {"records": sum(1 for r in recs if r["work"] == k), "kept": sum(1 for r in kept if r["work"] == k),
                          "linked": sum(1 for r in links if r["work"] == k)} for k in ("drill", "plug")}
    rep["dropped_pre_district_or_registration"] = sum(1 for r in recs if r["raw_date"] and not r["date"])
    rep["dropped_no_date"] = sum(1 for r in recs if not r["raw_date"])
    dp = [r for r in links if r["district_parcel"]]
    rep["district_parcel_agrees"] = {"n": len(dp), "same": sum(1 for r in dp if str(r["district_parcel"]) == r["prop_id"])}
    ad = [r for r in links if r.get("addr_pid")]
    rep["situs_address_agrees"] = {"n": len(ad), "same": sum(1 for r in ad if r["addr_pid"] == r["prop_id"])}
    new = [r for r in links if not r["in_twdb"]]
    rep["twdb_overlap"] = {"drill_links_with_state_well_report": sum(1 for r in links if r["work"] == "drill" and r["state_well_report"]),
                           "drill_links_already_in_twdb": sum(1 for r in links if r["in_twdb"]),
                           "links_not_in_twdb": len(new)}
    newprops = {r["prop_id"] for r in new} - published
    rep["first_permit_properties_excluding_twdb_duplicates"] = {
        "all": len(newprops), "counted": len({p for p in newprops if geo.jurisdiction.get(p) not in LC.NOT_COUNTED})}
    json.dump(rep, open(os.path.join(OUT, "tgr-report.json"), "w"), indent=1)
    with open(os.path.join(OUT, "tgr-links.jsonl"), "w") as f:
        for r in links:
            f.write(json.dumps(r) + "\n")
    with open(os.path.join(OUT, "tgr-review15.jsonl"), "w") as f:
        for r in random.sample(links, min(15, len(links))):
            f.write(json.dumps(dict(r, situs=situs.addr.get(r["prop_id"]), jurisdiction=geo.jurisdiction.get(r["prop_id"]),
                                    published_permit=r["prop_id"] in published)) + "\n")
    print(json.dumps(rep, indent=1))


# ---- stage-rrc-pst: was stage_rrc_pst.py
def cmd_stage_rrc_pst():
    """Stage the RRC and TCEQ PST links (`rrc-pst` output) as property_improvement lexicon records, as two separate
files. Nothing here publishes or uploads.

PST (tceq_pst-staged.jsonl.gz): construction notifications and tank installations only (a registration on its own
is not staged). improvement_type CommercialConstruction.
  - Notification: improvement_action from its work flags (Replacement > Installation=New > Removal/Abandonment=Remove
    > Repair/Return to Service=Repair > Improvement/Stage I=Alteration; none = Other), application_received_date =
    form received date, improvement_status Permitted (the notice TCEQ requires before tank construction),
    completion_date null.
  - Tank installation: improvement_action New, improvement_status Completed, completion_date = tank install date.
  - flags.date_year_only marks rows whose kept date is 1 January (only the year is known).
RRC (rrc_wellpermit-staged.jsonl.gz): permits that report a spud date only, improvement_type
WellPermit, permit_issue_date = issue date, status Cancelled when RRC cancelled it else Permitted. Approved by
the owner (2026-11-27): wells with a spud date only.

FCC ASR (excluded/fcc_asr-pending-owner-decision.jsonl.gz, from fcc_asr.py links): antenna structures with a date
constructed whose point lands inside one parcel. A registration, not a permit: excluded by the owner (2026-11-27).
improvement_type CommercialConstruction, improvement_action New, improvement_status Completed, completion_date =
date constructed, permit_number = ASR registration number; issue/dismantle dates and owner stay in provenance.

TGR GCD (tgr_wellpermit-staged.jsonl.gz, from `tgr-wells` links): district well drilling and plugging permits,
point inside one parcel, leaving out wells already published through TWDB (same state well report). WellPermit;
drill: action New, status Completed with completion_date when the district has a completion date, else Permitted;
plug: action Remove, status Completed, completion_date = plugging date. permit_number = district id.

Each line: prop_id, property_cid, jurisdiction, first_permit (not in #202's property_improvement group), counted
(jurisdiction where first permits are counted), flags, provenance, and property_improvement (the lexicon record,
validated against the pinned class schema).

Usage: state.py stage-rrc-pst <rrc_pst_out_dir> <parcel_index.parquet> <pi_parcel.parquet> <class_schema.json> <stage_dir>
       <fcc-asr-links.jsonl> <tgr-links.jsonl>
"""
    import collections, gzip, json, os, sys

    import jsonschema
    import pyarrow.parquet as pq

    OUT, PIDX, PI, SCHEMA, STAGE, FCC, TGR = sys.argv[1:8]
    os.makedirs(os.path.join(STAGE, "excluded"), exist_ok=True)
    NOT_COUNTED = {"San Antonio", "Converse", "Universal City", "Leon Valley", "Balcones Heights",
                   "Fort Sam Houston", "Lackland AFB", "Randolph AFB", None, ""}
    PST_URL = "https://www.tceq.texas.gov/assets/public/admin/data/docs/{}"
    TGR_URL = "https://gisservices.halff.com/ags/rest/services/TGRGCD/TGRGCD_PROD_PUBLIC/MapServer/0/query"
    FCC_URL = "https://data.fcc.gov/download/pub/uls/complete/r_tower.zip"
    RRC_URL = "https://mft.rrc.texas.gov/link/e99fbe81-40cd-4a79-b992-9fc71d0f06d4"  # daf804.txt.gz, permit master
    NOC_ACTIONS = [("Replacement", {"UST Replacement"}), ("New", {"UST Installation", "AST Installation"}),
                   ("Remove", {"UST Removal", "UST Abandonment"}), ("Repair", {"UST Repair", "UST Return to Service"}),
                   ("Alteration", {"UST Improvement", "UST Stage I", "AST Stage I"})]

    par = {r["prop_id"]: r for r in pq.read_table(PIDX, columns=["prop_id", "property_cid", "jurisdiction"]).to_pylist()}
    published = set(pq.read_table(PI, columns=["parcel_identifier"]).column(0).to_pylist())
    validator = jsonschema.Draft7Validator(json.load(open(SCHEMA)), format_checker=jsonschema.FormatChecker())


    def links(path):
        path = path if os.path.isabs(path) else os.path.join(OUT, path)
        return [json.loads(l) for l in (gzip.open(path, "rt") if path.endswith(".gz") else open(path))]


    def pi(request_url, rid, **kw):
        rec = {"source_http_request": {"method": "GET", "url": request_url}, "request_identifier": rid,
               "contractor_type": None, "completion_date": None}
        rec.update(kw)
        return rec


    def pst_row(r):
        f = r["fac"]
        if r["kind"] == "NOC":
            work = set(r["work"])
            action = next((a for a, w in NOC_ACTIONS if work & w), "Other")
            rec = pi(PST_URL.format("pst_const_notif.txt"), r["id"], improvement_type="CommercialConstruction",
                     improvement_action=action, improvement_status="Permitted", permit_required=True,
                     permit_number=r["id"].split("-")[-1], application_received_date=r["received"])
            extra = {"work": r["work"], "scheduled_construction_date": r["scheduled"], "description": r["desc"]}
        elif r.get("install"):
            rec = pi(PST_URL.format("pst_ust.txt" if r["kind"] == "UST" else "pst_ast.txt"), r["id"],
                     improvement_type="CommercialConstruction", improvement_action="New", improvement_status="Completed",
                     completion_date=r["install"])
            extra = {"tank_id": r["tank_id"], "tank_status": r["status"], "registered": r["registered"]}
        else:
            return None  # registration without an install date
        return rec, {"date_year_only": r["date"].endswith("-01-01")}, {
            "source": "tceq_pst", "kind": r["kind"], "link": r["how"], "facility_id": f["fac_id"], "facility_name": f["name"],
            "facility_type": f["type"], "site_address": f"{f['addr']}, {f['city']} TX {f['zip']}", **extra}


    def rrc_row(r):
        if not r["spud"]:
            return None
        rec = pi(RRC_URL, r["id"], improvement_type="WellPermit", improvement_action="New",
                 improvement_status="Cancelled" if r["cancelled"] else "Permitted", permit_required=True,
                 permit_number=r["permit_no"], permit_issue_date=r["issued"], application_received_date=r["received"])
        return rec, {"owner_approved_spud_date_only": True}, {
            "source": "rrc_drilling_permits", "link": r["how"], "api": r["api"], "lease": r["lease"], "well_no": r["well_no"],
            "operator_no": r["operator_no"], "spud_date": r["spud"], "surface_location_nad83": r["coords"]}


    def fcc_row(r):
        rec = pi(FCC_URL, r["id"], improvement_type="CommercialConstruction", improvement_action="New",
                 improvement_status="Completed", completion_date=r["date"], permit_number=r["registration"])
        return rec, {"pending_owner_decision": True, "registration_not_permit": True}, {
            "source": "fcc_asr", "link": r["how"], "registration": r["registration"], "asr_status": r["status"],
            "date_issued": r["issued"], "date_dismantled": r["dismantled"], "structure_type": r["structure_type"],
            "owner": r["owner"], "site_address": f"{r['address']}, {r['city']} TX {r['zip']}", "point_nad83": r["coords"]}


    def tgr_row(r):
        if r["in_twdb"]:
            return None  # the same well is already published through TWDB
        drill = r["work"] == "drill"
        rec = pi(TGR_URL, r["id"], improvement_type="WellPermit", improvement_action="New" if drill else "Remove",
                 improvement_status="Completed" if r["completed"] else "Permitted", permit_required=True,
                 permit_number=r["district_id"], completion_date=r["date"] if r["completed"] else None)
        return rec, {}, {"source": "tgr_gcd", "work": r["work"], "link": r["how"], "well_id": r["well_id"],
                         "application_type": r["app_type"], "well_status": r["well_status"], "well_use": r["well_use"],
                         "owner": r["owner"], "address": r["address"], "district_parcel": r["district_parcel"],
                         "state_well_report": r["state_well_report"], "plugging_report": r["plugging_report"],
                         "work_date": r["date"], "point": r["coords"]}


    report = {}
    for name, src, fn, out in (("tceq_pst", "tceq_pst-links.jsonl.gz", pst_row, "tceq_pst-staged.jsonl.gz"),
                               ("rrc_wellpermit", "rrc_drilling_permits-links.jsonl.gz", rrc_row,
                                "rrc_wellpermit-staged.jsonl.gz"),
                               ("fcc_asr", FCC, fcc_row, "excluded/fcc_asr-pending-owner-decision.jsonl.gz"),
                               ("tgr_wellpermit", TGR, tgr_row, "tgr_wellpermit-staged.jsonl.gz")):
        rows, errors, not_in_county = [], [], set()
        for r in links(src):
            got = fn(r)
            if not got:
                continue
            rec, flags, prov = got
            rec = {k: v for k, v in rec.items() if v is not None or k in ("contractor_type", "completion_date")}
            errs = [e.message for e in validator.iter_errors(rec)]
            if errs:
                errors.append({"id": r["id"], "errors": errs})
                continue
            p = par.get(r["prop_id"])
            if not p:  # situs parcel with no property in the County group: nothing to attach the record to
                not_in_county.add(r["prop_id"])
                continue
            rows.append({"prop_id": r["prop_id"], "property_cid": p["property_cid"], "jurisdiction": p["jurisdiction"],
                         "first_permit": r["prop_id"] not in published, "counted": p["jurisdiction"] not in NOT_COUNTED,
                         "flags": flags, "provenance": prov, "property_improvement": rec})
        with gzip.open(os.path.join(STAGE, out), "wt") as f:
            for row in rows:
                f.write(json.dumps(row, sort_keys=True) + "\n")
        props = {r["prop_id"] for r in rows}
        first = {r["prop_id"] for r in rows if r["first_permit"]}
        report[name] = {"file": out, "records": len(rows), "validation_errors": len(errors), "linked_props_not_in_county_group": len(not_in_county), "error_sample": errors[:5],
                        "properties": len(props), "first_permit_properties_all": len(first),
                        "first_permit_properties_counted": len({r["prop_id"] for r in rows if r["first_permit"] and r["counted"]}),
                        "by_action": dict(collections.Counter(r["property_improvement"].get("improvement_action") for r in rows)),
                        "by_status": dict(collections.Counter(r["property_improvement"]["improvement_status"] for r in rows)),
                        "by_kind": dict(collections.Counter(r["provenance"].get("kind", "W-1") for r in rows)),
                        "date_year_only": sum(1 for r in rows if r["flags"].get("date_year_only"))}
    json.dump(report, open(os.path.join(STAGE, "staged-report.json"), "w"), indent=1)
    print(json.dumps(report, indent=1))


# ---- rrc-recent-stage: was rrc_recent_stage.py
def cmd_rrc_recent_stage():
    """Stage RRC W-1 drilling permits approved on/after 2024-12-02 in Bexar (Oracle ruling 4 exception: live permits count
as Permitted, dated by approval). Inputs: res_029.html (public query) and detail/d*.html; link by GPS point in BCAD parcel.
usage: state.py rrc-recent-stage <dir>"""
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


COMMANDS = {
    'parcels': cmd_parcels,
    'link': cmd_link,
    'rrc-pst': cmd_rrc_pst,
    'tgr-wells': cmd_tgr_wells,
    'stage-rrc-pst': cmd_stage_rrc_pst,
    'rrc-recent-stage': cmd_rrc_recent_stage,
}
HELP = {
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
