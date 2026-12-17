"""Link harvested city-portal permits to Collin parcels.

Rules (no fuzzy matching; ambiguous = unlinked, counted):
  princeton  MainParcel is the Collin CAD propid (verified by address agreement)
  mckinney   MainParcel is the Collin CAD geoid (R-xxxx-...); mapped to propid through the roll.
             Falls back to unique situs address + ZIP when the geoid is blank or unknown
  allen, prosper  unique situs address: house number + pre-direction + street name + ZIP
  frisco     unique situs address within parcels whose address city is FRISCO
             (house number + street name with the trailing street-type word removed)
  dallas     unique situs address: number + street (type removed) + ZIP, Collin parcels only
  mygov cities  the harvester looked up each parcel address; linked when that address
             belongs to exactly one parcel

Writes run/data/permits-portals/linked.jsonl (one line per linked permit:
city, source_key, permit_number, pid, method, raw) and prints per-city counts.
Usage: python3 -I portals/link-city-permits.py
"""
import json, os, re, sys, glob
import duckdb

here = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(here, "..", "run", "data", "permits-portals")
T = os.path.join(here, "..", "publish", "county", "tables")
SUFFIX = {"DR", "DRIVE", "LN", "LANE", "ST", "STREET", "AVE", "AVENUE", "CT", "COURT", "TRL", "TRAIL", "WAY", "BLVD",
          "RD", "ROAD", "PKWY", "PARKWAY", "CIR", "CIRCLE", "PL", "PLACE", "TER", "TERRACE", "HWY", "LOOP", "PATH", "XING",
          "SQ", "PT", "PASS", "RUN", "BND", "BEND", "CV", "COVE", "GLN", "HL", "HOLW", "TRCE", "WALK", "ROW", "ALY", "FWY", "EXPY"}
DIRS = {"N", "S", "E", "W", "NE", "NW", "SE", "SW"}


def norm(s):
    return re.sub(r"\s+", " ", re.sub(r"[^A-Z0-9 ]", " ", (s or "").upper())).strip()


def split_addr(a):
    """'1234 N DODGETON DR APT 5' -> ('1234', 'N DODGETON')"""
    a = norm(re.split(r"\b(APT|UNIT|STE|SUITE|BLDG|#)\b", (a or "").upper())[0])
    t = a.split(" ")
    if len(t) < 2 or not re.match(r"^\d+[A-Z]?$", t[0]):
        return None, None
    rest = t[1:]
    while len(rest) > 1 and rest[-1] in SUFFIX | DIRS:
        rest = rest[:-1]
    return t[0], " ".join(rest)


con = duckdb.connect()
con.execute(f"""create table pa as
  select pr.parcel_identifier pid, upper(trim(a.street_number)) num,
         trim(regexp_replace(regexp_replace(upper(coalesce(a.street_pre_directional_text,'')||' '||a.street_name),'[^A-Z0-9 ]',' ','g'),' +',' ','g')) st,
         left(a.postal_code,5) zip, upper(a.city_name) city
  from read_parquet('{T}/property/*.parquet') pr
  join read_parquet('{T}/property_has_address/*.parquet') l on l.from_cid = pr.cid
  join read_parquet('{T}/address/*.parquet') a on a.cid = l.to_cid
  where nullif(trim(a.street_number),'') is not null""")
props = {r[0] for r in con.execute(f"select parcel_identifier from read_parquet('{T}/property/*.parquet')").fetchall()}


def index(keyfn):
    idx = {}
    for pid, num, st, zip_, city in con.execute("select pid,num,st,zip,city from pa").fetchall():
        k = keyfn(num, st, zip_, city)
        if k:
            idx.setdefault(k, set()).add(pid)
    return idx


by_zip = index(lambda n, s, z, c: (n, s, z))
by_city = index(lambda n, s, z, c: (n, s, c))
out = open(os.path.join(D, "linked.jsonl"), "w")
stats = {}


def emit(city, key, num, pid, method, raw):
    out.write(json.dumps({"city": city, "source_key": key, "permit_number": num, "pid": pid, "method": method, "raw": raw}, sort_keys=True) + "\n")


def unique(idx, k):
    s = idx.get(k)
    return (next(iter(s)), "unique") if s and len(s) == 1 else (None, "ambiguous" if s else "no_match")


# EnerGov
for city in ("allen", "prosper", "princeton"):
    f = os.path.join(D, city, "permits.jsonl")
    if not os.path.exists(f):
        continue
    st = stats.setdefault(city, {"permits": 0, "linked": 0, "ambiguous": 0, "no_match": 0})
    for line in open(f):
        r = json.loads(line); st["permits"] += 1
        if city == "princeton":
            pid = r.get("MainParcel") if r.get("MainParcel") in props else None
            res = "unique" if pid else "no_match"; method = "appraisal_propid"
        else:
            a = r.get("Address") or {}
            k = ((a.get("AddressLine1") or "").strip().upper(), norm((a.get("PreDirection") or "") + " " + (a.get("AddressLine2") or "")), (a.get("PostalCode") or "")[:5])
            pid, res = unique(by_zip, k); method = "unique_situs_address_zip"
        if pid:
            st["linked"] += 1; emit(city, r["CaseId"], r.get("CaseNumber"), pid, method, r)
        else:
            st[res] += 1

# McKinney (EnerGov, harvested from the shared US Mac Studio): geoid -> propid via the roll
f = os.path.join(D, "mckinney", "permits.jsonl.gz")
if os.path.exists(f):
    import gzip
    geo = {}
    for pg in glob.glob(os.path.join(here, "..", "run", "data", "roll", "pages", "*.json.gz")):
        for r in json.load(gzip.open(pg)):
            g = (r.get("geoid") or "").strip().upper()
            if g and r.get("propid") is not None and str(r["propid"]) in props:
                geo.setdefault(g, set()).add(str(r["propid"]))
    st = stats.setdefault("mckinney", {"permits": 0, "linked": 0, "linked_geoid": 0, "linked_address": 0, "ambiguous": 0, "no_match": 0})
    for line in gzip.open(f, "rt"):
        r = json.loads(line); st["permits"] += 1
        g = (r.get("MainParcel") or "").strip().upper()
        cand = geo.get(g, set())
        if len(cand) == 1:
            pid, res, method = next(iter(cand)), "unique", "appraisal_geoid"
        else:
            a = r.get("Address") or {}
            k = ((a.get("AddressLine1") or "").strip().upper(), norm((a.get("PreDirection") or "") + " " + (a.get("AddressLine2") or "")), (a.get("PostalCode") or "")[:5])
            pid, res = unique(by_zip, k); method = "unique_situs_address_zip"
        if pid:
            st["linked"] += 1; st["linked_geoid" if method == "appraisal_geoid" else "linked_address"] += 1
            emit("mckinney", r["CaseId"], r.get("CaseNumber"), pid, method, r)
        else:
            st[res] += 1

# Weston (CivicGov): Parcel # is the Collin CAD propid; linked only when the permit's house
# number and street agree with that parcel's situs (the portal's City field is unreliable)
f = os.path.join(D, "weston", "permits.jsonl")
if os.path.exists(f):
    situs = {}
    for pid, num, st_, zip_, c in con.execute("select pid,num,st,zip,city from pa").fetchall():
        situs.setdefault(pid, set()).add((num, st_))
    st = stats.setdefault("weston", {"permits": 0, "linked": 0, "ambiguous": 0, "no_match": 0})
    for line in open(f):
        r = json.loads(line); st["permits"] += 1
        pid = r.get("Parcel #")
        n, s = split_addr(r.get("Location"))
        # roll street names carry no type; allow one trailing type word the SUFFIX list lacks (e.g. "VW")
        ok = pid in props and bool(s) and any(n == sn and (s == ss or s.rsplit(" ", 1)[0] == ss) for sn, ss in situs.get(pid, ()))
        if ok:
            st["linked"] += 1; emit("weston", f"civicgov:{r['portal_id']}", r.get("Permit #") or r.get("Application #"), pid, "appraisal_propid_address_agrees", r)
        else:
            st["no_match"] += 1

# Frisco (eTRAKiT CSV)
f = os.path.join(D, "frisco", "permits.jsonl")
if os.path.exists(f):
    st = stats.setdefault("frisco", {"permits": 0, "linked": 0, "ambiguous": 0, "no_match": 0})
    for line in open(f):
        r = json.loads(line); st["permits"] += 1
        n, s = split_addr(r.get("SITE ADDRESS"))
        pid, res = unique(by_city, (n, s, "FRISCO")) if n else (None, "no_match")
        if pid:
            st["linked"] += 1; emit("frisco", r.get("RECORDID") or r.get("PERMIT NO"), r.get("PERMIT NO"), pid, "unique_situs_address_city", r)
        else:
            st[res] += 1

# Dallas open data: every row of the current set (2018+) and the four fiscal-year sets
# (2010-10 .. 2018-09), deduped by permit number (current set wins). Rows with a ZIP must
# match number + street + ZIP; rows without a ZIP link only when number + street is unique
# among Collin parcels whose situs city is DALLAS (Dallas addresses are city-unique).
# Most fiscal-year rows carry no site address at all and cannot be linked.
FULL = os.path.join(D, "dallas", "full")
if os.path.isdir(FULL):
    by_dallas = {}
    for pid, num, st_, zip_, c in con.execute("select pid,num,st,zip,city from pa where city='DALLAS'").fetchall():
        by_dallas.setdefault((num, st_), set()).add(pid)
    st = stats.setdefault("dallas", {"permits": 0, "linked": 0, "ambiguous": 0, "no_match": 0, "no_site_address": 0})
    seen = set()
    for ds in ("e7gq-4sah", "w2uy-zn9f", "rzm4-tcqx", "fs84-rv8z", "azf5-sdcr"):
        for line in open(os.path.join(FULL, ds + ".jsonl")):
            r = json.loads(line)
            if r.get("permit_number") in seen:
                continue
            seen.add(r.get("permit_number")); st["permits"] += 1
            n, s = split_addr(r.get("street_address"))
            if not n:
                st["no_site_address" if not r.get("street_address") else "no_match"] += 1
                continue
            z = (r.get("zip_code") or "")[:5]
            if z:
                pid, res = unique(by_zip, (n, s, z)); method = "unique_situs_address_zip"
            else:
                pid, res = unique(by_dallas, (n, s)); method = "unique_situs_address_city_dallas_no_zip"
            if pid:
                st["linked"] += 1; emit("dallas", r.get("permit_number"), r.get("permit_number"), pid, method, dict(r, dataset=ds))
            else:
                st[res] += 1

# MyGov cities
for j in glob.glob(os.path.join(D, "*", "journal.jsonl")):
    city = os.path.basename(os.path.dirname(j))
    if city == "frisco":
        continue
    st = stats.setdefault(city, {"permits": 0, "linked": 0, "ambiguous": 0, "no_match": 0})
    seen = set()
    for line in open(j):
        r = json.loads(line)
        for loc in r["locations"]:
            for p in loc["projects"]:
                if p["id"] in seen:
                    continue
                seen.add(p["id"]); st["permits"] += 1
                if len(r["pids"]) == 1:
                    st["linked"] += 1
                    emit(city, f"mygov:{p['id']}", p.get("code_id"), r["pids"][0], "address_lookup_single_parcel", dict(p, location=loc["address"], location_id=loc["location_id"]))
                else:
                    st["ambiguous"] += 1
out.close()
print(json.dumps(stats, indent=1))
