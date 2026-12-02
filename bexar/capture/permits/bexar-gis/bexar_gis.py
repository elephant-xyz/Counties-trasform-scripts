"""Bexar County GIS pulls: BxCoMAT address fields and the county address points.
usage: bexar_gis.py <subcommand> <args>"""
import sys


# ---- bxcomat: was bxcomat_pull.py
def cmd_bxcomat():
    """Pull BxCoMAT (maps.bexar.org PW/BxCoOpenGov/MapServer/0) address fields only (no owner fields, no geometry), paged by
OBJECTID ranges of 1000. Resumable. Writes <out>/pages/<lo>.json and receipts.jsonl (url, params, status, sha256, rows).
usage: bexar_gis.py bxcomat <out-dir>"""
    import hashlib, json, os, sys, time, urllib.parse, urllib.request
    OUT = sys.argv[1]; os.makedirs(f"{OUT}/pages", exist_ok=True)
    URL = "https://maps.bexar.org/arcgis/rest/services/PW/BxCoOpenGov/MapServer/0/query"
    FIELDS = "OBJECTID,PropID,HOUSE_NUMB,PreDir,Street_Nam,Street_Typ,PostDir,Situs_unit,ZIPCode,Address,City"
    def get(params):
        for a in range(6):
            try:
                b = urllib.request.urlopen(urllib.request.Request(URL + "?" + urllib.parse.urlencode(params),
                                           headers={"User-Agent": "bexar-permits-linker/1.0 (Elephant Atlas)"}), timeout=90).read()
                d = json.loads(b)
                if "error" in d: raise RuntimeError(d["error"])
                return b, d
            except Exception as e:
                print("retry", params.get("where"), e, flush=True); time.sleep(5 * (a + 1))
        raise SystemExit("failed " + str(params))
    _, st = get({"where": "1=1", "outStatistics": json.dumps([{"statisticType": "min", "onStatisticField": "OBJECTID", "outStatisticFieldName": "lo"},
                                                             {"statisticType": "max", "onStatisticField": "OBJECTID", "outStatisticFieldName": "hi"}]), "f": "json"})
    lo, hi = st["features"][0]["attributes"]["lo"], st["features"][0]["attributes"]["hi"]
    print("oid range", lo, hi, flush=True)
    rc = open(f"{OUT}/receipts.jsonl", "a"); total = 0
    for a in range(lo, hi + 1, 1000):
        p = f"{OUT}/pages/{a}.json"
        if os.path.exists(p): total += len(json.load(open(p))["features"]); continue
        params = {"where": f"OBJECTID>={a} AND OBJECTID<{a + 1000}", "outFields": FIELDS, "returnGeometry": "false", "orderByFields": "OBJECTID", "f": "json"}
        b, d = get(params)
        if d.get("exceededTransferLimit"): raise SystemExit(f"page {a} exceeded limit")
        open(p, "wb").write(b); total += len(d["features"])
        rc.write(json.dumps({"url": URL, "params": params, "status": 200, "sha256": hashlib.sha256(b).hexdigest(), "rows": len(d["features"]),
                             "file": os.path.basename(p), "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}) + "\n"); rc.flush()
        time.sleep(0.3)
    print("done rows", total, flush=True); open(f"{OUT}/DONE", "w").write(str(total))


# ---- address-points: was dl_ap.py
def cmd_address_points():
    """Download Bexar County address points (all fields + WGS84 point), 2 workers, with receipts."""
    import json, hashlib, time, datetime, urllib.parse, urllib.request, os, concurrent.futures as cf
    U = 'https://services7.arcgis.com/uFAr0LUPy14bDaLg/arcgis/rest/services/BexarCountyAPs041626/FeatureServer/0/query'
    OUT = os.path.expandvars('$BEXAR_WORK_DIR/sa/raw/bexar_ap'); os.makedirs(OUT, exist_ok=True)
    N, PAGE = 921772, 2000

    def fetch(off):
        p = {'where': '1=1', 'outFields': 'FID,HOUSE_NUMB,StreetNumS,PreDir,Street_Nam,Street_Typ,PostDir,ZIPCode,Address,unit,addrtype',
             'outSR': '4326', 'orderByFields': 'FID', 'resultOffset': off, 'resultRecordCount': PAGE, 'f': 'json'}
        path = f'{OUT}/page_{off:07d}.json'
        if os.path.exists(path) and os.path.getsize(path) > 1000:
            return None
        q = U + '?' + urllib.parse.urlencode(p)
        for a in range(6):
            try:
                with urllib.request.urlopen(q, timeout=120) as r:
                    b = r.read(); s = r.status
                if b'"features"' in b:
                    break
            except Exception as e:
                s = str(e)
            time.sleep(2 ** a)
        open(path, 'wb').write(b)
        return {'url': q, 'utc': datetime.datetime.now(datetime.UTC).isoformat(), 'status': s, 'sha256': hashlib.sha256(b).hexdigest(), 'path': path}

    with cf.ThreadPoolExecutor(2) as ex, open(f'{OUT}/receipts.jsonl', 'a') as rc:
        for r in ex.map(fetch, range(0, N, PAGE)):
            if r:
                rc.write(json.dumps(r) + '\n'); rc.flush()
    print('done')


COMMANDS = {
    'bxcomat': cmd_bxcomat,
    'address-points': cmd_address_points,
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
