"""Recover DCAD parcel links for City of Dallas 2018+ permits left unlinked in wave 6 (dry run for wave 7).

Input:  work/wave6/linked.parquet  (rows jur='dallas', dup is null, acct is null)
Output: work/wave7dry-dallas-rematch/{linked.parquet, link_summary.json, report.md}
Captures (with receipts): captures/gis/dallas-address-points/{geocode,parcels}/

Methods, applied in this order, each only when it yields exactly one account that is in the DCAD
situs set wave_normalize.py links against (2026cur, CITY_JURIS_DESC='DALLAS', DIVISION_CD<>'BPP',
account present in out/full/dallas-county-tables/property):
  1. street_alias_unique   (no_situs_match) house number + street name with inner spaces removed and
                           a standalone JR dropped ("L B J FWY" = "LBJ FWY", "BELT LINE" = "BELTLINE",
                           "MARTIN LUTHER KING BLVD" = "MARTIN LUTHER KING JR BLVD"), unique in DCAD Dallas.
  2. address_point_unique  (no_situs_match) the City of Dallas address-point locator
                           (ToolServices/Dallas_Address_Points_Locator) returns a PointAddress with
                           score 100 whose house number equals the permit's and whose street equals the
                           permit's street (same alias key); the point falls inside exactly one City of
                           Dallas tax parcel polygon (Basemap/DallasTaxParcels, ACCT = DCAD account).
  3. unit_normalized_unique (ambiguous_situs) the permit unit, compared as uppercase alphanumerics with
                           leading zeros removed and a leading UNIT/APT/STE/# word dropped, equals the
                           DCAD UNIT_ID (same normalization) of exactly one account at that address.
No nearest-house-number guessing; ambiguous condo/tower rows without such a unit stay unlinked.

Usage: dallas_rematch.py geocode | parcels | match       (geocode and parcels are resumable)
"""
import datetime, gzip, hashlib, json, os, re, sys, time
import requests

WD = os.environ["DALLAS_WORKDIR"]
sys.path.insert(0, f"{WD}/scripts")
from addr_std import std  # noqa: E402

CAP = f"{WD}/captures/gis/dallas-address-points"
OUT = f"{WD}/work/wave7dry-dallas-rematch"
IN = f"{WD}/work/wave6/linked.parquet"
CT = f"{WD}/out/full/dallas-county-tables"
W5 = f"{WD}/out/wave5/dallas-property_improvement-tables/property"
GIS = "https://gis.dallascityhall.com/arcgis/rest/services"
GEO = f"{GIS}/ToolServices/Dallas_Address_Points_Locator/GeocodeServer/geocodeAddresses"
PAR = f"{GIS}/Basemap/DallasTaxParcels/FeatureServer/0/query"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"
GEO_BATCH, SHARD = 500, 200


def alias_key(addr):
    """House number + street with a standalone JR dropped and all spaces removed."""
    if not addr:
        return None
    t = addr.split()
    if len(t) < 2 or not re.match(r"^\d", t[0]):
        return None
    return t[0] + " " + "".join(x for x in t[1:] if x != "JR")


def unit_key(u):
    if not u:
        return None
    u = re.sub(r"^(UNIT|APT|STE|SUITE|NO|#)\s*", "", str(u).upper().strip())
    u = re.sub(r"[^A-Z0-9]", "", u).lstrip("0")
    return u or None


def session():
    s = requests.Session()
    s.headers["User-Agent"] = UA
    return s


def receipts(sub):
    d = f"{CAP}/{sub}"
    os.makedirs(d, exist_ok=True)
    done = {}
    p = f"{d}/receipts.jsonl"
    if os.path.exists(p):
        for ln in open(p):
            r = json.loads(ln)
            if r["http_status"] == 200 and os.path.exists(f"{d}/{r['file']}"):
                done[r["file"]] = r
    return d, done


def fetch(s, d, fn, method, url, params):
    for attempt in range(5):
        t = time.time()
        try:
            r = s.post(url, data=params, timeout=180) if method == "POST" else s.get(url, params=params, timeout=180)
            if r.status_code == 200 and b'"error"' not in r.content[:200]:
                break
        except requests.RequestException as e:
            print("retry", fn, e, flush=True)
        time.sleep(10 * (attempt + 1))
    else:
        raise SystemExit(f"failed {fn}")
    b = r.content
    with gzip.open(f"{d}/{fn}", "wb") as f:
        f.write(b)
    rec = {"url": url, "method": method, "params": params,
           "fetched_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
           "http_status": r.status_code, "bytes": len(b), "sha256": hashlib.sha256(b).hexdigest(), "file": fn,
           "encoding_on_disk": "gzip", "elapsed_s": round(time.time() - t, 3)}
    with open(f"{d}/receipts.jsonl", "a") as f:
        f.write(json.dumps(rec) + "\n")
    return json.loads(b)


def con():
    import duckdb
    c = duckdb.connect()
    c.sql("SET memory_limit='3GB'"); c.sql("SET threads=2")
    return c


def target_addresses():
    c = con()
    rows = c.sql(f"""select distinct address from '{IN}' where jur='dallas' and dup is null and acct is null
                     and link_basis='no_situs_match' and address is not null order by address""").fetchall()
    return [r[0] for r in rows]


def cmd_geocode():
    d, done = receipts("geocode")
    addrs = target_addresses()
    # the ordered address list is part of the request record: ResultID n = addrs[batch*GEO_BATCH + n - 1]
    with open(f"{d}/addresses.json", "w") as f:
        json.dump(addrs, f)
    s = session()
    for b in range(0, len(addrs), GEO_BATCH):
        fn = f"batch_{b // GEO_BATCH:03d}.json.gz"
        if fn in done:
            continue
        recs = [{"attributes": {"OBJECTID": i + 1, "Street": a}} for i, a in enumerate(addrs[b:b + GEO_BATCH])]
        js = fetch(s, d, fn, "POST", GEO, {"addresses": json.dumps({"records": recs}), "outSR": "2276", "f": "json"})
        print(fn, len(js.get("locations", [])), flush=True)
        time.sleep(1)


def geocode_hits():
    """addr -> (x, y, StAddr) for score-100 PointAddress hits whose number and street agree."""
    d = f"{CAP}/geocode"
    addrs = json.load(open(f"{d}/addresses.json"))
    hits, stats = {}, {"addresses": len(addrs), "located": 0, "point_100": 0, "agree": 0}
    for b in range(0, len(addrs), GEO_BATCH):
        js = json.loads(gzip.open(f"{d}/batch_{b // GEO_BATCH:03d}.json.gz").read())
        for loc in js.get("locations", []):
            a = loc["attributes"]
            addr = addrs[b + a["ResultID"] - 1]
            if loc.get("score", 0) > 0:
                stats["located"] += 1
            if loc.get("score") != 100 or a.get("Addr_type") != "PointAddress":
                continue
            stats["point_100"] += 1
            st = std(a.get("StAddr"))
            if a.get("AddNum") != addr.split()[0] or alias_key(st) != alias_key(addr):
                continue
            stats["agree"] += 1
            hits[addr] = (loc["location"]["x"], loc["location"]["y"], a.get("StAddr"))
    return hits, stats


def cmd_parcels():
    """One point-intersects query per address point (multipoint queries time out on this server).
    Responses are stored in shards of SHARD points (pts_NNN.jsonl.gz, one JSON body per line, in
    points.json order); receipts.jsonl has one line per request with its shard file and line number."""
    from concurrent.futures import ThreadPoolExecutor
    d, _ = receipts("parcels")
    hits, stats = geocode_hits()
    print(stats, flush=True)
    keys = sorted(hits)
    with open(f"{d}/points.json", "w") as f:
        json.dump([[k, hits[k][0], hits[k][1]] for k in keys], f)
    s = session()

    def one(x, y):
        params = {"geometry": f"{x},{y}", "geometryType": "esriGeometryPoint", "spatialRel": "esriSpatialRelIntersects",
                  "inSR": "2276", "outFields": "ACCT,GIS_ACCT,ST_NUM,ST_DIR,ST_NAME,ST_TYPE,UNITID,CITY,APPRAISALYEAR,MUTIACCT",
                  "returnGeometry": "false", "f": "json"}
        for attempt in range(5):
            t = time.time()
            try:
                r = s.get(PAR, params=params, timeout=120)
                if r.status_code == 200 and b'"features"' in r.content:
                    return params, r, time.time() - t
            except requests.RequestException:
                pass
            time.sleep(5 * (attempt + 1))
        raise SystemExit(f"failed point {x},{y}")

    with ThreadPoolExecutor(4) as ex:
        for b in range(0, len(keys), SHARD):
            fn = f"pts_{b // SHARD:03d}.jsonl.gz"
            if os.path.exists(f"{d}/{fn}"):
                continue
            chunk = keys[b:b + SHARD]
            res = list(ex.map(lambda k: one(hits[k][0], hits[k][1]), chunk))
            now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
            with gzip.open(f"{d}/{fn}.tmp", "wb") as f:
                for _, r, _ in res:
                    f.write(r.content.replace(b"\n", b" ") + b"\n")
            with open(f"{d}/receipts.jsonl", "a") as f:
                for i, (params, r, el) in enumerate(res):
                    f.write(json.dumps({"url": PAR, "method": "GET", "params": params, "fetched_at": now,
                                        "http_status": r.status_code, "bytes": len(r.content),
                                        "sha256": hashlib.sha256(r.content).hexdigest(), "file": fn, "line": i,
                                        "encoding_on_disk": "gzip jsonl (newlines in body replaced by spaces)",
                                        "elapsed_s": round(el, 3)}) + "\n")
            os.replace(f"{d}/{fn}.tmp", f"{d}/{fn}")
            print(fn, b + len(chunk), "of", len(keys), flush=True)


def point_accounts():
    """addr -> sorted distinct ACCTs of the tax parcels intersecting the address point (None if not captured)."""
    d = f"{CAP}/parcels"
    pts = json.load(open(f"{d}/points.json"))
    res = {}
    for b in range(0, len(pts), SHARD):
        fn = f"{d}/pts_{b // SHARD:03d}.jsonl.gz"
        if not os.path.exists(fn):
            continue
        for (addr, _, _), ln in zip(pts[b:b + SHARD], gzip.open(fn).read().splitlines()):
            js = json.loads(ln)
            res[addr] = sorted({f["attributes"]["ACCT"].strip() for f in js.get("features", []) if f["attributes"].get("ACCT")})
    return res


def cmd_match():
    import pandas as pd
    os.makedirs(OUT, exist_ok=True)
    c = con()
    c.create_function("std", lambda s: std(s), return_type="VARCHAR", null_handling="special")
    c.create_function("akey", alias_key, return_type="VARCHAR", null_handling="special")
    c.create_function("ukey", unit_key, return_type="VARCHAR", null_handling="special")
    c.sql(f"""create table situs as select i.ACCOUNT_NUM acct, std(trim(STREET_NUM)||' '||trim(FULL_STREET_NAME)) addr,
       nullif(ltrim(trim(coalesce(UNIT_ID,'')),'0'),'') unit
       from '{WD}/work/dcad/info_2026cur.parquet' i join '{WD}/work/dcad/val_2026cur.parquet' v using(ACCOUNT_NUM)
       where i.DIVISION_CD<>'BPP' and v.CITY_JURIS_DESC='DALLAS'
       and i.ACCOUNT_NUM in (select request_identifier from read_parquet('{CT}/property/*.parquet'))""")
    c.sql("alter table situs add column akey varchar; update situs set akey = akey(addr)")
    c.sql("alter table situs add column ukey varchar; update situs set ukey = ukey(unit)")
    c.sql(f"create table base as select * from '{IN}'")
    c.sql("""create table tgt as select distinct address, unit, link_basis from base
             where jur='dallas' and dup is null and acct is null and link_basis in ('no_situs_match','ambiguous_situs')""")

    # 1. street alias
    c.sql("""create table m_alias as select t.address, any_value(s.acct) acct, count(distinct s.acct) n
             from (select distinct address from tgt where link_basis='no_situs_match') t
             join situs s on s.akey = akey(t.address) group by t.address""")
    # 2. address point -> parcel
    pa = point_accounts() if os.path.exists(f"{CAP}/parcels/points.json") else {}
    hits, gstats = geocode_hits() if os.path.exists(f"{CAP}/geocode/addresses.json") else ({}, {})
    df = pd.DataFrame([(a, ",".join(v), len(v), hits[a][2]) for a, v in pa.items()],
                      columns=["address", "accts", "n_parcel", "matched_addr"])
    c.register("pa_df", df)
    c.sql("""create table m_point as select address, accts acct, n_parcel, matched_addr from pa_df where n_parcel=1
             and accts in (select acct from situs)""")
    # 3. normalized unit for ambiguous
    c.sql("""create table m_unit as select t.address, t.unit, any_value(s.acct) acct, count(distinct s.acct) n
             from (select distinct address, unit from tgt where link_basis='ambiguous_situs' and ukey(unit) is not null) t
             join situs s on s.addr = t.address and s.ukey = ukey(t.unit) group by all""")

    c.sql("""create table pick as
       select address, null::varchar unit, acct, 'street_alias_unique' basis from m_alias where n=1
       union all select address, null, acct, 'address_point_unique' from m_point
             where address not in (select address from m_alias where n=1)
       union all select address, unit, acct, 'unit_normalized_unique' from m_unit where n=1""")
    c.sql("""create table out as select b.* replace (
          coalesce(b.acct, p.acct) as acct,
          case when p.acct is not null then p.basis else b.link_basis end as link_basis)
       from base b left join pick p on b.jur='dallas' and b.dup is null and b.acct is null and p.address=b.address
          and ((p.basis <> 'unit_normalized_unique' and b.link_basis='no_situs_match')
               or (p.basis = 'unit_normalized_unique' and b.link_basis='ambiguous_situs' and p.unit=b.unit))""")
    assert c.sql("select count(*) from out").fetchall()[0][0] == c.sql("select count(*) from base").fetchall()[0][0]
    c.sql(f"copy out to '{OUT}/linked.parquet' (format parquet, compression zstd)")

    w5 = f"read_parquet('{W5}/*.parquet')"
    c.sql(f"create table w5 as select distinct parcel_identifier from {w5}")
    c.sql("""create table rec as select * from out where link_basis in
             ('street_alias_unique','address_point_unique','unit_normalized_unique')""")
    by = c.sql("""select link_basis, count(*) permits, count(distinct address) addresses, count(distinct acct) properties,
                  count(distinct acct) filter (where acct not in (select parcel_identifier from w5)) properties_new_vs_wave5
                  from rec group by 1 order by 2 desc""").fetchall()
    tot = c.sql("""select count(*), count(distinct address), count(distinct acct),
                   count(distinct acct) filter (where acct not in (select parcel_identifier from w5)) from rec""").fetchall()[0]
    before = c.sql("""select link_basis, count(*) from base where jur='dallas' and dup is null and acct is null group by 1""").fetchall()
    after = c.sql("""select link_basis, count(*) from out where jur='dallas' and dup is null and acct is null group by 1""").fetchall()
    dl = c.sql("""select count(distinct acct) filter (where acct is not null) from out where jur='dallas'""").fetchall()[0][0]
    dl0 = c.sql("""select count(distinct acct) filter (where acct is not null) from base where jur='dallas'""").fetchall()[0][0]
    nsitus = c.sql("select count(*) from situs").fetchall()[0][0]
    ptstats = c.sql("""select count(*), count(*) filter (where n_parcel=1), count(*) filter (where n_parcel=0),
                       count(*) filter (where n_parcel>1),
                       count(*) filter (where n_parcel=1 and accts not in (select acct from situs)) from pa_df""").fetchall()[0]
    same_street = c.sql("""select count(*) filter (where regexp_replace(s.addr,'^\\S+\\s+','') = regexp_replace(m.address,'^\\S+\\s+','')),
                           count(*) from m_point m join situs s on s.acct=m.acct
                           where m.address not in (select address from m_alias where n=1)""").fetchall()[0]
    summary = {
        "generated_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "input": IN, "output": f"{OUT}/linked.parquet", "dry_run": True,
        "dallas_situs_accounts": nsitus,
        "by_method": [dict(zip(["link_basis", "permits", "addresses", "properties", "properties_new_vs_wave5"], r)) for r in by],
        "total_recovered": dict(zip(["permits", "addresses", "properties", "properties_new_vs_wave5"], tot)),
        "dallas_unlinked_before": dict(before), "dallas_unlinked_after": dict(after),
        "dallas_distinct_linked_properties": {"wave6": dl0, "wave7dry": dl},
        "geocode": gstats,
        "address_points_in_parcels": dict(zip(["points", "one_parcel", "no_parcel", "multi_parcel", "one_parcel_not_in_dcad_dallas_situs"], ptstats)),
        "address_point_links_same_street_as_dcad_situs": {"same": same_street[0], "of": same_street[1]},
        "alias_ambiguous_addresses": c.sql("select count(*) from m_alias where n>1").fetchall()[0][0],
        "unit_ambiguous_addresses": c.sql("select count(*) from m_unit where n>1").fetchall()[0][0],
    }
    json.dump(summary, open(f"{OUT}/link_summary.json", "w"), indent=1)
    sample = c.sql("""select r.link_basis, r.permit_number, r.issue_date, r.raw_address, r.unit, r.acct, s.addr dcad_situs, s.unit dcad_unit
                      from rec r join situs s on s.acct=r.acct order by hash(r.case_id) limit 20""").fetchall()
    write_report(summary, sample)
    print(json.dumps(summary, indent=1))


def write_report(s, sample):
    L = ["# Dallas 2018+ permit re-link: wave 7 dry run", "",
         f"Generated {s['generated_at']} by `scripts/dallas_rematch.py match`. Dry run: nothing built, hashed or uploaded.", "",
         "Input `work/wave6/linked.parquet`; output `work/wave7dry-dallas-rematch/linked.parquet` (same columns and rows; "
         "only City of Dallas rows that were `no_situs_match` or `ambiguous_situs` can change, getting `acct` and a new `link_basis`).", "",
         "## Recovered by method", "",
         "| link_basis | permits | addresses | properties | properties with no wave-5 permit |", "|---|---:|---:|---:|---:|"]
    for r in s["by_method"]:
        L.append(f"| {r['link_basis']} | {r['permits']:,} | {r['addresses']:,} | {r['properties']:,} | {r['properties_new_vs_wave5']:,} |")
    t = s["total_recovered"]
    L += [f"| **total** | **{t['permits']:,}** | **{t['addresses']:,}** | **{t['properties']:,}** | **{t['properties_new_vs_wave5']:,}** |", "",
          "\"Properties with no wave-5 permit\" = recovered accounts absent from `parcel_identifier` in "
          "`out/wave5/dallas-property_improvement-tables/property/*.parquet`.", "",
          f"Distinct DCAD accounts linked by any City of Dallas permit row (published or new): wave 6 {s['dallas_distinct_linked_properties']['wave6']:,} → dry run "
          f"{s['dallas_distinct_linked_properties']['wave7dry']:,}.", "",
          "Unlinked Dallas permits (dup is null) before → after:", ""]
    keys = sorted(set(s["dallas_unlinked_before"]) | set(s["dallas_unlinked_after"]))
    L += ["| reason | wave 6 | dry run |", "|---|---:|---:|"]
    L += [f"| {k} | {s['dallas_unlinked_before'].get(k, 0):,} | {s['dallas_unlinked_after'].get(k, 0):,} |" for k in keys]
    g, p = s["geocode"], s["address_points_in_parcels"]
    L += ["", "## Address-point method details", "",
          f"- Distinct unmatched addresses sent to the City of Dallas address-point locator: {g.get('addresses', 0):,}; "
          f"located at all {g.get('located', 0):,}; score-100 PointAddress {g.get('point_100', 0):,}; "
          f"house number and street agree {g.get('agree', 0):,}.",
          f"- Of those points: inside exactly one tax parcel {p['one_parcel']:,}, none {p['no_parcel']:,}, "
          f"several (stacked parcels) {p['multi_parcel']:,}; single parcel but account not in DCAD Dallas situs "
          f"(e.g. Collin/Denton-county Dallas) {p['one_parcel_not_in_dcad_dallas_situs']:,}.",
          f"- Address-point links whose DCAD situs is on the same street as the permit: "
          f"{s['address_point_links_same_street_as_dcad_situs']['same']:,} of {s['address_point_links_same_street_as_dcad_situs']['of']:,}; "
          "the rest are secondary addresses (corner lots, shopping centres, campuses) whose city address point sits in a parcel DCAD "
          "lists under another frontage.",
          f"- Addresses where the alias key matched several DCAD accounts (left unlinked): {s['alias_ambiguous_addresses']:,}; "
          f"ambiguous addresses where the normalized unit still matched several accounts: {s['unit_ambiguous_addresses']:,}.", "",
          "Captures with receipts (url, params, fetched_at, http_status, bytes, sha256, file): "
          "`captures/gis/dallas-address-points/geocode/` (geocodeAddresses batches; `addresses.json` maps ResultID to address) "
          "and `captures/gis/dallas-address-points/parcels/` (one DallasTaxParcels point-intersects query per address point, stored in `pts_NNN.jsonl.gz` shards in `points.json` order; one receipt per request with file + line).", "",
          "## Sample of 20 recovered rows", "",
          "| link_basis | permit | issued | raw address | unit | acct | DCAD situs | DCAD unit |", "|---|---|---|---|---|---|---|---|"]
    for r in sample:
        L.append("| " + " | ".join("" if v is None else str(v).replace("|", "/") for v in r) + " |")
    open(f"{OUT}/report.md", "w").write("\n".join(L) + "\n")


if __name__ == "__main__":
    {"geocode": cmd_geocode, "parcels": cmd_parcels, "match": cmd_match}[sys.argv[1]]()
