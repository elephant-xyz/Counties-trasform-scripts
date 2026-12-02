"""SA legacy permits still unlinked after the converter: situs index, point-in-parcel relink, no-zip situs rule.
usage: sa_legacy.py <subcommand> <args>"""
import sys
import types


def _ns(d):
    """A library section's names as attributes (what `import <section>` gave before)."""
    return types.SimpleNamespace(**{k: v for k, v in d.items() if not k.startswith('__')})


# ---- norm (library): was norm.py
def _lib_norm():
    """Address normalization shared by the SA rename-relink scripts (USPS Pub 28 style)."""
    import re

    SUF = {
        'STREET': 'ST', 'STR': 'ST', 'AVENUE': 'AVE', 'AV': 'AVE', 'AVN': 'AVE', 'DRIVE': 'DR', 'DRV': 'DR',
        'ROAD': 'RD', 'LANE': 'LN', 'BOULEVARD': 'BLVD', 'BLV': 'BLVD', 'COURT': 'CT', 'CIRCLE': 'CIR',
        'CIRCL': 'CIR', 'PLACE': 'PL', 'PARKWAY': 'PKWY', 'PKY': 'PKWY', 'PARKWY': 'PKWY', 'HIGHWAY': 'HWY',
        'TRAIL': 'TRL', 'TR': 'TRL', 'WAY': 'WAY', 'TERRACE': 'TER', 'TERR': 'TER', 'LOOP': 'LOOP',
        'PASS': 'PASS', 'PATH': 'PATH', 'RUN': 'RUN', 'COVE': 'CV', 'CRESCENT': 'CRES', 'CROSSING': 'XING',
        'SQUARE': 'SQ', 'POINT': 'PT', 'PLAZA': 'PLZ', 'EXPRESSWAY': 'EXPY', 'FREEWAY': 'FWY', 'GLEN': 'GLN',
        'HEIGHTS': 'HTS', 'HILL': 'HL', 'HOLLOW': 'HOLW', 'KNOLL': 'KNL', 'MEADOW': 'MDW', 'MEADOWS': 'MDWS',
        'RIDGE': 'RDG', 'SPRING': 'SPG', 'SPRINGS': 'SPGS', 'VIEW': 'VW', 'VISTA': 'VIS', 'BEND': 'BND',
        'CREEK': 'CRK', 'GROVE': 'GRV', 'PARK': 'PARK', 'ROW': 'ROW', 'WALK': 'WALK', 'ALLEY': 'ALY',
        'LANDING': 'LNDG', 'MANOR': 'MNR', 'OAKS': 'OAKS', 'PINES': 'PNES', 'SPUR': 'SPUR', 'GAP': 'GAP',
        'BLUFF': 'BLF', 'CANYON': 'CYN', 'CAUSEWAY': 'CSWY', 'GARDENS': 'GDNS', 'GATEWAY': 'GTWY',
        'ISLAND': 'IS', 'JUNCTION': 'JCT', 'LAKE': 'LK', 'MILL': 'ML', 'ORCHARD': 'ORCH', 'OVAL': 'OVAL',
        'PEAK': 'PEAK', 'PRAIRIE': 'PR', 'RANCH': 'RNCH', 'SHOALS': 'SHLS', 'SUMMIT': 'SMT', 'VALLEY': 'VLY',
        'VILLAGE': 'VLG', 'WELLS': 'WLS', 'WOODS': 'WDS', 'CRES': 'CRES', 'CROSSROAD': 'XRD',
    }
    DIR = {'NORTH': 'N', 'SOUTH': 'S', 'EAST': 'E', 'WEST': 'W', 'NORTHEAST': 'NE', 'NORTHWEST': 'NW',
           'SOUTHEAST': 'SE', 'SOUTHWEST': 'SW', 'N.': 'N', 'S.': 'S', 'E.': 'E', 'W.': 'W'}


    def norm_street(s):
        """Normalize a street name (no house number) to 'PRE NAME SUF POST'."""
        if not s:
            return ''
        s = s.upper().replace('.', ' ').replace(',', ' ').replace('#', ' ')
        s = re.sub(r'\s+', ' ', s).strip()
        t = s.split(' ')
        t = [DIR.get(x, x) for x in t]
        if len(t) > 1 and t[-1] in SUF:
            t[-1] = SUF[t[-1]]
        elif len(t) > 2 and t[-2] in SUF and t[-1] in ('N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW'):
            t[-2] = SUF[t[-2]]
        return ' '.join(t)


    def strip_suffix(s):
        """Base name without directionals and suffix, for rename lookups."""
        t = s.split(' ')
        if t and t[0] in ('N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW') and len(t) > 1:
            t = t[1:]
        if len(t) > 1 and t[-1] in ('N', 'S', 'E', 'W', 'NE', 'NW', 'SE', 'SW'):
            t = t[:-1]
        if len(t) > 1 and t[-1] in set(SUF.values()):
            t = t[:-1]
        return ' '.join(t)


    SITUS = re.compile(r'^(\d+)\s*([A-Z])?\s+(.+?),\s*([^,]*),\s*TX\s*(\d{5})?')


    def parse_situs(u):
        """'13103 CAMINO CARLOS, SAN ANTONIO, TX 78233' -> (number, street_norm, zip)."""
        if not u:
            return None
        m = SITUS.match(u.upper().strip())
        if not m:
            return None
        return m.group(1), norm_street(m.group(3)), m.group(5) or ''
    return _ns(locals())


norm = _lib_norm()


# ---- build-index: was build_index.py
def cmd_build_index():
    import os
    """Build BCAD situs index from Atlas County tables: (num, street_norm, zip) -> {property_cid}."""
    import sys, pickle, collections
    import duckdb
    parse_situs = norm.parse_situs

    A = os.path.expandvars('$BEXAR_WORK_DIR/sa/atlas')
    rows = duckdb.sql(f"""
  select a.unnormalized_address, a.property_cid, p.parcel_identifier
  from '{A}/c_address.parquet' a join '{A}/c_property.parquet' p using (property_cid)
  where json_extract_string(a.source_http_request, '$.url') like 'https://maps.bexar.org/%'
""").fetchall()
    idx = collections.defaultdict(set)
    streets = collections.defaultdict(set)   # (street_norm, zip) -> numbers
    pid = dict(duckdb.sql(f"select property_cid, parcel_identifier from '{A}/c_property.parquet'").fetchall())
    for u, pc, bcad in rows:
        r = parse_situs(u)
        if not r:
            continue
        num, st, z = r
        idx[(num, st, z)].add(pc)
        streets[(st, z)].add(num)
    permitted = set(x[0] for x in duckdb.sql(f"select distinct property_cid from '{A}/p_phpi.parquet'").fetchall())
    print('situs keys', len(idx), 'street/zip', len(streets), 'properties', len(pid), 'permitted', len(permitted & set(pid)))
    pickle.dump({'idx': dict(idx), 'streets': dict(streets), 'pid': pid, 'permitted': permitted},
                open(os.path.expandvars('$BEXAR_WORK_DIR/sa/atlas/index.pkl'), 'wb'))


# ---- pip-relink: was pip_relink.py
def cmd_pip_relink():
    import os
    """Relink unmatched SA legacy permits by point-in-parcel agreeing with the address.

For each unmatched row (number, street, zip):
  1. Find Bexar County address points with the same house number and normalized street name.
     Prefer points in the permit's zip; require that all matching points fall in one BCAD parcel.
  2. That parcel's property must have a BCAD situs on the same normalized street
     (class A: same number too -> address agrees exactly except zip;
      class B: number differs -> parcel carries one situs for several address points).
Only one property may result. Raw address-point pages carry receipts in raw/bexar_ap.
"""
    import sys, glob, json, csv, gzip, pickle, collections
    norm_street, parse_situs = norm.norm_street, norm.parse_situs
    import duckdb
    from shapely import STRtree, Polygon, points

    A = os.path.expandvars('$BEXAR_WORK_DIR/sa/atlas')
    D = pickle.load(open(f'{A}/index.pkl', 'rb'))
    pid, permitted = D['pid'], D['permitted']

    # BCAD situs per property: set of (num, street) and streets
    situs = collections.defaultdict(set)
    for u, pc in duckdb.sql(f"select unnormalized_address, property_cid from '{A}/c_address.parquet' where json_extract_string(source_http_request, '$.url') like 'https://maps.bexar.org/%'").fetchall():
        r = parse_situs(u)
        if r:
            situs[pc].add((r[0], r[1]))

    # Parcel polygons
    geoms, gpc = [], []
    for poly, pc in duckdb.sql(f"select polygon, property_cid from '{A}/c_geometry.parquet' where polygon is not null").fetchall():
        try:
            pts = [(p['longitude'], p['latitude']) for p in json.loads(poly)]
            if len(pts) >= 4:
                g = Polygon(pts)
                if not g.is_valid:
                    g = g.buffer(0)
                geoms.append(g); gpc.append(pc)
        except Exception:
            pass
    tree = STRtree(geoms)
    print('polygons', len(geoms))

    # Address points: (num, street_norm) -> list of (x, y, zip, address, fid, page)
    aps = collections.defaultdict(list)
    for page in sorted(glob.glob(os.path.expandvars('$BEXAR_WORK_DIR/sa/raw/bexar_ap/page_*.json'))):
        for f in json.load(open(page)).get('features', []):
            a = f['attributes']; g = f.get('geometry')
            if not g or not a.get('HOUSE_NUMB'):
                continue
            st = norm_street(' '.join(x for x in (a.get('PreDir'), a.get('Street_Nam'), a.get('Street_Typ'), a.get('PostDir')) if x))
            aps[(str(a['HOUSE_NUMB']), st)].append((g['x'], g['y'], str(a.get('ZIPCode') or ''), a.get('Address'), a['FID'], page.rsplit('/', 1)[1]))
    print('address point keys', len(aps))

    rows = [r for r in csv.DictReader(gzip.open(os.path.expandvars('$BEXAR_WORK_DIR/sa/builder/sa-legacy-unlinked.csv.gz'), 'rt')) if r['reason'] == 'unmatched']
    cache, stats, out = {}, collections.Counter(), []
    for r in rows:
        num = r['street_number'].strip(); st = norm_street(r['street_name_norm']); z = r['zip'][:5]
        key = (num, st, z)
        if key not in cache:
            res = None
            cand = aps.get((num, st), [])
            inz = [c for c in cand if c[2] == z]
            use = inz or cand
            if not use:
                res = ('no_address_point',)
            else:
                hits = set()
                for c in use:
                    for i in tree.query(points(c[0], c[1]), predicate='intersects'):
                        hits.add(gpc[i])
                if len(hits) != 1:
                    res = ('parcel_not_unique' if hits else 'no_parcel',)
                else:
                    pc = next(iter(hits)); s = situs.get(pc, set())
                    if (num, st) in s:
                        res = ('A', pc, use)
                    elif any(x[1] == st for x in s):
                        res = ('B', pc, use)
                    else:
                        res = ('situs_disagrees',)
            cache[key] = res
        res = cache[key]
        stats[res[0]] += 1
        if res[0] in ('A', 'B'):
            pc, use = res[1], res[2]
            c = use[0]
            out.append({
                'permit_number': r['permit_number'], 'source_xlsx': r['source_xlsx'],
                'legacy_street_key_raw': r['street_key_raw'], 'legacy_address': f'{num} {st} {z}',
                'property_cid': pc, 'parcel_identifier': pid.get(pc), 'first_permit_property': pc not in permitted,
                'link_class': res[0],
                'link_rule': 'point-in-parcel; parcel situs has same number and street (zip differs)' if res[0] == 'A'
                             else 'point-in-parcel; parcel situs on same street, different number (one situs for several address points)',
                'address_point': {'address': c[3], 'zip': c[2], 'fid': c[4], 'x': c[0], 'y': c[1], 'n_points': len(use),
                                  'source_http_request': {'method': 'GET', 'url': 'https://services7.arcgis.com/uFAr0LUPy14bDaLg/arcgis/rest/services/BexarCountyAPs041626/FeatureServer/0/query',
                                                          'params': {'where': f'FID={c[4]}', 'outFields': '*', 'outSR': '4326', 'f': 'json'}},
                                  'request_identifier': str(c[4]), 'raw_page': c[5]},
            })
    for cls in ('A', 'B'):
        sel = [o for o in out if o['link_class'] == cls]
        with open(os.path.expandvars(f'$BEXAR_WORK_DIR/sa/stage/sa_legacy_pip_relinks_class{cls}.jsonl'), 'w') as f:
            for o in sel:
                f.write(json.dumps(o) + '\n')
        print(cls, 'rows', len(sel), 'properties', len({o['property_cid'] for o in sel}),
              'first-permit properties', len({o['property_cid'] for o in sel if o['first_permit_property']}))
    print(dict(stats))


# ---- nozip-situs: was nozip_situs.py
def cmd_nozip_situs():
    """Linker gap from the class B check: 47,533 situs rows carry the city in the key and no zip
('5402 SAN PEDRO AVE SAN ANTONIO', ''), so a street+zip lookup never reaches them. Rule: a row the current
linker leaves unmatched links when its normalized number+street equals the city-stripped situs of exactly one
parcel countywide, and that parcel's situs has no zip. usage: sa_legacy.py nozip-situs <rows.jsonl> <out-dir>"""
    import collections, json, os, random, re, sys
    import pyarrow.parquet as pq
    DATA_DIR = os.environ["BEXAR_DATA_DIR"]
    IN_DIR = os.environ["BEXAR_IN_DIR"]
    CONVERT_DIR = os.environ["BEXAR_CONVERT_DIR"]
    WORK_DIR = os.environ["BEXAR_WORK_DIR"]
    H = os.path.expanduser("~"); sys.path.insert(0, f"{CONVERT_DIR}/tracks/sa-permits/lib")
    sys.path.insert(0, f"{WORK_DIR}")
    import addr_norm, situs_link
    A = f"{DATA_DIR}/atlas/county6"; PI = f"{DATA_DIR}/atlas/pi214"; OUT = sys.argv[2]; os.makedirs(OUT, exist_ok=True)
    import importlib.machinery, importlib.util
    spec = importlib.util.spec_from_loader("bsab", importlib.machinery.SourceFileLoader("bsab", f"{CONVERT_DIR}/tracks/buildsa-permits/build"))
    BSA = importlib.util.module_from_spec(spec); sys.path.insert(0, f"{CONVERT_DIR}/vendor/oracle-bexar/common"); spec.loader.exec_module(BSA)
    idx = situs_link.SitusIndex(f"{A}/situs.tsv", "norm")
    by = collections.defaultdict(set); nozip = set(); sit = {}
    for line in open(f"{A}/situs.tsv"):
        k, z, p, _ = line.rstrip("\n").split("\t")
        s = addr_norm.norm(BSA.CITY_RE.sub("", k).strip(" ,")); by[s].add(p); sit[p] = k
        if not z: nozip.add(p)
    grp = set(pq.read_table(f"{PI}/parcel.parquet", columns=["parcel_identifier"]).column(0).to_pylist())
    held = set()
    for f in (f"{IN_DIR}/next/units/final/first_permit_property_ids.txt", f"{IN_DIR}/next/lv2124/out/first_permit_property_ids.txt", "/tmp/bsb_fp.txt"):
        held |= set(open(f).read().split())
    held |= {r["bcad_prop_id"] for r in map(json.loads, open(f"{IN_DIR}/next/ossf/bexar-candidate-ossf-dated.jsonl"))} - grp
    held |= {str(r["parcel_identifier"]) for n in ("sa_legacy_rename_relinks", "sa_legacy_pip_relinks_classA") for r in map(json.loads, open(f"{IN_DIR}/next/sa-relink/in/{n}.jsonl"))} - grp
    held |= {r["link"]["prop_id"] for r in map(json.loads, open(f"{IN_DIR}/next/fm-occ/in/fm_permit_events_linked.jsonl"))} - grp
    st = collections.Counter(); links = []
    for line in open(sys.argv[1]):
        r = json.loads(line)
        if r["pub"]: continue
        if r["src"] == "sa-legacy": key = r["key"]
        else:
            key = BSA.strip_trailing_unit(BSA.UNIT_RE.sub("", r["street"]).strip(" ,"))
        if not re.match(r"\d+[A-Z]?\s+\S", key): continue
        cands, basis, why = idx.link(key, r["zip"], True)
        if why != "unmatched": continue
        st[(r["src"], "unmatched")] += 1
        c = by.get(addr_norm.norm(key), set())
        if len(c) == 1 and next(iter(c)) in nozip:
            p = next(iter(c)); st[(r["src"], "linked")] += 1
            links.append({"src": r["src"], "n": r["n"], "key": key, "zip": r["zip"], "pid": p, "situs": sit[p], "first_permit": p not in grp, "raw": r["raw"]})
        elif len(c) > 1: st[(r["src"], "ambiguous")] += 1
    fp = {x["pid"] for x in links if x["first_permit"]}
    sm = {"counts": {f"{a}|{b}": v for (a, b), v in sorted(st.items())}, "permits": len(links), "properties": len({x['pid'] for x in links}),
          "first_permit_vs_214": len(fp), "net_of_held": len(fp - held), "by_src_fp": dict(collections.Counter(x["src"] for x in links if x["first_permit"]))}
    json.dump(sm, open(f"{OUT}/summary.json", "w"), indent=1); print(json.dumps(sm, indent=1))
    with open(f"{OUT}/links.jsonl", "w") as f:
        for x in links: f.write(json.dumps(x) + "\n")
    open(f"{OUT}/first_permit_property_ids.txt", "w").write("\n".join(sorted(fp - held, key=int)) + "\n")
    fpl = [x for x in links if x["first_permit"]]
    for x in random.Random(30).sample(fpl, min(30, len(fpl))):
        print(x["src"], x["n"], "|", x["key"], x["zip"], "|", x["pid"], x["situs"], "|", str(x["raw"])[:50])


COMMANDS = {
    'build-index': cmd_build_index,
    'pip-relink': cmd_pip_relink,
    'nozip-situs': cmd_nozip_situs,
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
