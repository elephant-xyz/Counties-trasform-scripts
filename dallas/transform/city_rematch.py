"""Recover DCAD links for non-Dallas wave-2 permits left unlinked (dry run; nothing built or uploaded).

Input:  work/wave2/linked.parquet  rows with dup null, exclude null, acct null and link_basis in
        (no_situs_match, ambiguous_situs) for the given jurisdictions.
Output: work/<OUTDIR>/{linked.parquet, link_summary.json, report.md}  (OUTDIR default wave8dry-rematch;
        linked.parquet holds only the recovered rows, same columns as the input).

Methods, each only when it yields exactly one DCAD account inside the jurisdiction's DCAD cities
(the same situs set wave_normalize.py uses: 2026cur, DIVISION_CD<>'BPP', account in the county tables):
  core_alias_unique    (no_situs_match) house number + core street: uppercase alphanumerics, leading and
                       trailing N/S/E/W dropped, last street suffix dropped, JR dropped, highway names folded
                       (U S HWY 67 / US 67 / HWY 67 = HWY67; STATE HWY 121 / SH 121 = HWY121; FARM ROAD = FM),
                       spaces removed ("BELTLINE RD W" = "W BELT LINE RD").
  core_alias_dir       same key, several accounts, exactly one whose street direction equals the permit's.
  street_fuzzy_unique  (no_situs_match) same house number, letters-only core street (length >= 6, same first
                       letter) within one edit of exactly one DCAD core street at that number in the city,
                       e.g. BUCKINHAM = BUCKINGHAM; numbered streets (15TH/25TH) are never fuzzy-matched.
  In every method a direction given on both sides must agree (W CARRIER PKWY never links to N CARRIER PKWY).
  dcad_account_core_agree (parcel_address_conflict) the city printed a DCAD account whose situs has the permit's
                       house number and the same core street (or one edit away, letters only), directions not
                       disagreeing: the wave-2 conflict was formatting only (BELTLINE RD E = E BELT LINE RD).
  unit_normalized_unique (ambiguous_situs) unit (leading UNIT/APT/STE/# and zeros dropped) equals the DCAD
                       UNIT_ID of exactly one account at that standardized address.
Grand Prairie rows that get an account are checked against published legacy permits (same account and
legacy number, or same account and issue day), as wave_normalize.py does; those are marked dup.

Usage: city_rematch.py <jur> [<jur> ...]     (run one or a few small ones at a time; DuckDB capped)
"""
import collections, datetime, json, os, re, sys
import duckdb

WD = os.environ["DALLAS_WORKDIR"]
sys.path.insert(0, f"{WD}/scripts")
from addr_std import SUFFIX, std  # noqa: E402

IN = f"{WD}/work/wave2/linked.parquet"
OUT = f"{WD}/work/{os.environ.get('OUTDIR', 'wave8dry-rematch')}"
CT = f"{WD}/out/full/dallas-county-tables"
PIT = f"{WD}/out/wave7/dallas-property_improvement-tables"
JUR_CITY = {"mesquite": ["MESQUITE"], "coppell": ["COPPELL"], "cedar-hill": ["CEDAR HILL"], "duncanville": ["DUNCANVILLE"],
            "addison": ["ADDISON"], "desoto": ["DESOTO"], "farmers-branch": ["FARMERS BRANCH"],
            "grand-prairie": ["GRAND PRAIRIE"], "glenn-heights": ["GLENN HEIGHTS"]}
DIRS = {"N", "S", "E", "W", "NORTH", "SOUTH", "EAST", "WEST"}
D1 = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W"}


def split_addr(a):
    """'125 CLARK RD N' -> ('125', 'CLARK RD N')."""
    if not a:
        return None, None
    m = re.match(r"^(\d+)[A-Z]?\s+(.+)$", a.strip().upper())
    return (m.group(1).lstrip("0") or "0", m.group(2)) if m else (None, None)


def core(street):
    """Core street key and its direction: ('BELTLINE', 'W')."""
    s = re.sub(r"[^A-Z0-9 ]", " ", street.upper())
    s = re.sub(r"\b(U S|US|STATE|ST|SH|S H|TX|TEXAS)\s+(HWY|HIGHWAY)\b", "HWY", s)
    s = re.sub(r"\b(HIGHWAY|US|SH|STATE HWY)\s+(?=\d)", "HWY ", s)
    s = re.sub(r"\bFARM (ROAD|RD|TO MARKET( ROAD| RD)?)\b", "FM", s)
    t = s.split()
    d = None
    while t and t[0] in DIRS and len(t) > 1:
        d = D1.get(t[0], t[0]); t = t[1:]
    while len(t) > 1 and t[-1] in DIRS:
        d = d or D1.get(t[-1], t[-1]); t = t[:-1]
    if len(t) > 1 and t[-1] in SUFFIX and not re.match(r"^\d", t[-1]):
        t = t[:-1]
        while len(t) > 1 and t[-1] in DIRS:  # "HIDDEN LAKES S DR"
            d = d or D1.get(t[-1], t[-1]); t = t[:-1]
    t = [x for x in t if x != "JR"]
    return "".join(t), d


def unit_key(u):
    if not u:
        return None
    u = re.sub(r"^(UNIT|APT|STE|SUITE|NO|#)\s*", "", str(u).upper().strip())
    u = re.sub(r"[^A-Z0-9]", "", u).lstrip("0")
    return u or None


def edit1(a, b):
    if a == b or abs(len(a) - len(b)) > 1:
        return a == b
    if len(a) == len(b):
        diff = [i for i in range(len(a)) if a[i] != b[i]]
        return len(diff) == 1 or (len(diff) == 2 and diff[1] == diff[0] + 1 and a[diff[0]] == b[diff[1]] and a[diff[1]] == b[diff[0]])
    if len(a) > len(b):
        a, b = b, a
    i = 0
    while i < len(a) and a[i] == b[i]:
        i += 1
    return a[i:] == b[i + 1:]


def main(jurs):
    os.makedirs(OUT, exist_ok=True)
    c = duckdb.connect(); c.sql("SET threads=2"); c.sql("SET memory_limit='3GB'")
    allrec, summary = [], []
    for jur in jurs:
        cities = JUR_CITY[jur]
        situs = c.sql(f"""select i.ACCOUNT_NUM, trim(i.STREET_NUM), trim(i.FULL_STREET_NAME), nullif(trim(coalesce(i.UNIT_ID,'')),'')
            from '{WD}/work/dcad/info_2026cur.parquet' i join '{WD}/work/dcad/val_2026cur.parquet' v using(ACCOUNT_NUM)
            where i.DIVISION_CD<>'BPP' and v.CITY_JURIS_DESC in ({','.join("'" + x + "'" for x in cities)})
            and i.ACCOUNT_NUM in (select request_identifier from read_parquet('{CT}/property/*.parquet'))""").fetchall()
        by_core = collections.defaultdict(set)      # (num, core) -> {(acct, dir)}
        cores_at = collections.defaultdict(set)     # num -> {core}
        by_std_unit = collections.defaultdict(set)  # (std addr, unit key) -> {acct}
        situs_of = {}
        for acct, num, st, unit in situs:
            if not num or not st:
                continue
            n = num.lstrip("0") or "0"
            k, d = core(st)
            by_core[(n, k)].add((acct, d)); cores_at[n].add(k)
            situs_of[acct] = f"{num} {st}" + (f" #{unit}" if unit else "")
            if unit_key(unit):
                by_std_unit[(std(f"{num} {st}"), unit_key(unit))].add(acct)
        rows = c.sql(f"""select * from '{IN}' where jur=? and dup is null and exclude is null and acct is null
            and link_basis in ('no_situs_match','ambiguous_situs','parcel_address_conflict')""", params=[jur]).fetchdf()
        hint_situs = {}   # situs of the DCAD accounts the city printed on conflict rows (any DCAD city)
        for acct, num, st, unit in c.sql(f"""select i.ACCOUNT_NUM, trim(i.STREET_NUM), trim(i.FULL_STREET_NAME), nullif(trim(coalesce(i.UNIT_ID,'')),'')
                from '{WD}/work/dcad/info_2026cur.parquet' i where i.ACCOUNT_NUM in (select acct_hint from '{IN}'
                where jur=? and link_basis='parcel_address_conflict' and dup is null and exclude is null)""", params=[jur]).fetchall():
            if num and st:
                hint_situs[acct] = (num.lstrip("0") or "0", *core(st))
                situs_of.setdefault(acct, f"{num} {st}" + (f" #{unit}" if unit else ""))
        cnt = collections.Counter()
        rec = []
        for r in rows.to_dict("records"):
            acct = basis = None
            if r["link_basis"] == "no_situs_match":
                n, st = split_addr(r["address"])
                if n:
                    k, d = core(st)
                    # a direction on both sides that disagrees is a different street (W CARRIER != N CARRIER)
                    cand = {(a, dd) for a, dd in by_core.get((n, k), set()) if not (d and dd and dd != d)}
                    accts = {a for a, _ in cand}
                    if len(accts) == 1:
                        acct, basis = next(iter(accts)), "core_alias_unique"
                    elif len(accts) > 1 and d:
                        same = {a for a, dd in cand if dd == d}
                        if len(same) == 1:
                            acct, basis = next(iter(same)), "core_alias_dir"
                    elif not accts and len(k) >= 6 and k.isalpha():
                        near = [x for x in cores_at.get(n, ()) if len(x) >= 6 and x.isalpha() and x[0] == k[0] and edit1(k, x)]
                        if len(near) == 1:
                            a2 = {a for a, dd in by_core[(n, near[0])] if not (d and dd and dd != d)}
                            if len(a2) == 1:
                                acct, basis = next(iter(a2)), "street_fuzzy_unique"
            elif r["link_basis"] == "parcel_address_conflict":
                n, st = split_addr(r["address"])
                h = hint_situs.get(r["acct_hint"])
                if n and h and n == h[0]:
                    k, d = core(st)
                    if not (d and h[2] and d != h[2]) and (k == h[1] or (len(k) >= 6 and k.isalpha() and h[1].isalpha()
                                                                     and k[0] == h[1][0] and edit1(k, h[1]))):
                        acct, basis = r["acct_hint"], "dcad_account_core_agree"
            else:
                u = unit_key(r["unit"])
                if u and r["address"]:
                    a2 = by_std_unit.get((r["address"], u), set())
                    if len(a2) == 1:
                        acct, basis = next(iter(a2)), "unit_normalized_unique"
            if acct:
                r = dict(r); r["acct"], r["link_basis"] = acct, basis
                r["_dcad_situs"] = situs_of.get(acct)
                rec.append(r); cnt[basis] += 1
        print(jur, "candidates", len(rows), "recovered", dict(cnt), flush=True)
        allrec += rec
        summary.append({"jur": jur, "candidates": len(rows), "recovered": sum(cnt.values()), **cnt})
    if not allrec:
        print("nothing recovered"); return
    import pandas as pd
    df = pd.DataFrame(allrec)
    c.register("rec", df)
    c.sql("create table r as select * replace (cast(dup as varchar) as dup) from rec")
    if "grand-prairie" in jurs:
        c.sql(f"""create table pub as select pi.permit_number, pi.permit_issue_date d, pi.source_http_request s, r.property_cid
            from read_parquet('{PIT}/property_improvement/*.parquet') pi
            join read_parquet('{PIT}/property_has_property_improvement/*.parquet') r on r.to_cid=pi.cid
            where pi.source_http_request like '%ravingfans.gptx.org%'""")
        c.sql(f"""create table pubacct as select p.property_cid, p.request_identifier acct from read_parquet('{CT}/property/*.parquet') p
            where p.property_cid in (select distinct property_cid from pub)""")
        c.sql("""create table pk as select a.acct, pub.d,
            substr(pub.permit_number,1,2)||'-'||cast(try_cast(split_part(pub.permit_number,'-',2) as int) as varchar) gpkey
            from pub join pubacct a using(property_cid)""")
        c.sql("""update r set dup = case
            when exists (select 1 from pk where pk.acct=r.acct and pk.gpkey = substr(regexp_extract(r.permit_number,'(\\d{4})-(\\d+)',1),3,2)||'-'||
                 cast(try_cast(regexp_extract(r.permit_number,'(\\d{4})-(\\d+)',2) as int) as varchar)) then 'already_published_legacy_number'
            when exists (select 1 from pk where pk.acct=r.acct and pk.d=r.issue_date) then 'already_published_legacy_same_day' end
            where jur='grand-prairie'""")
    # a developer's master address carrying many new-home permits (2030 S FORUM DR: 280 new single-family
    # residences on one DCAD account) describes a whole subdivision, not that parcel: held back
    c.sql("""update r set dup='master_address_new_homes' where dup is null and (jur, address) in (select jur, address from r
        group by all having count(*) filter (where permit_type ilike '%new single%' or work_class ilike '%new single%'
        or permit_type ilike '%new resid%' or work_class ilike '%new resid%') >= 3)""")
    # any permit number already published for the same account (any source) is a duplicate too
    c.sql(f"""create table pubnum as select distinct pi.permit_number, p.request_identifier acct
        from read_parquet('{PIT}/property_improvement/*.parquet') pi
        join read_parquet('{PIT}/property_has_property_improvement/*.parquet') x on x.to_cid=pi.cid
        join read_parquet('{CT}/property/*.parquet') p on p.property_cid=x.property_cid
        where p.request_identifier in (select distinct acct from r)""")
    c.sql("update r set dup='already_published_same_number' where dup is null and exists (select 1 from pubnum n where n.acct=r.acct and n.permit_number=r.permit_number)")
    cols = [x[0] for x in c.sql(f"describe select * from '{IN}'").fetchall()]
    c.sql(f"copy (select {','.join(cols)} from r) to '{OUT}/linked.parquet'")
    c.sql(f"copy (select * from r) to '{OUT}/recovered_with_situs.parquet'")
    s2 = c.sql("""select jur, link_basis, count(*) permits, count(*) filter (where dup is null) new_permits,
        count(distinct acct) filter (where dup is null) properties from r group by all order by 1, 3 desc""").fetchall()
    json.dump({"generated": datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"), "per_jur": summary,
               "by_basis": [dict(zip(["jur", "link_basis", "permits", "new_permits", "properties"], x)) for x in s2]},
              open(f"{OUT}/link_summary.json", "w"), indent=1)
    for x in s2:
        print(*x, sep="\t")


if __name__ == "__main__":
    main(sys.argv[1:])
