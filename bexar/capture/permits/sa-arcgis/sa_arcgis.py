"""San Antonio ArcGIS Online open data: layer metadata, layer dumps, and the Permits_Issued pull.
usage: sa_arcgis.py <subcommand> <args>"""
import sys
import types


def _ns(d):
    """A library section's names as attributes (what `import <section>` gave before)."""
    return types.SimpleNamespace(**{k: v for k, v in d.items() if not k.startswith('__')})


# ---- meta (library): was meta.py
def _lib_meta():
    import json, sys, time, urllib.request, urllib.parse
    BASE = "https://services.arcgis.com/g1fRTDLeMgspWrYp/arcgis/rest/services"
    last = [0.0]
    def get(url, params=None):
        if params:
            url += "?" + urllib.parse.urlencode(params)
        wait = 1.1 - (time.time() - last[0])
        if wait > 0:
            time.sleep(wait)
        last[0] = time.time()
        with urllib.request.urlopen(url, timeout=120) as r:
            return json.load(r)

    def _main():
        for svc in sys.argv[1:]:
            s = get(f"{BASE}/{svc}/FeatureServer", {"f": "json"})
            for lyr in s.get("layers", []) + s.get("tables", []):
                u = f"{BASE}/{svc}/FeatureServer/{lyr['id']}"
                m = get(u, {"f": "json"})
                c = get(u + "/query", {"f": "json", "where": "1=1", "returnCountOnly": "true"})
                print(f"== {svc}/{lyr['id']} {m.get('name')} type={m.get('type')} count={c.get('count')} maxRec={m.get('maxRecordCount')} edit={m.get('editingInfo',{}).get('lastEditDate')}")
                print("   desc:", (m.get('description') or '')[:300].replace('\n', ' '))
                print("   fields:", ", ".join(f"{f['name']}({f['type'].replace('esriFieldType','')})" for f in m.get("fields", [])))
    return _ns(locals())


meta = _lib_meta()


# ---- dump: was dump.py
def cmd_dump():
    import os
    import json, sys
    get, BASE = meta.get, meta.BASE
    # usage: sa_arcgis.py dump Service/layer oidfield outfields outpath
    path, oid, fields, out = sys.argv[1:5]
    u = f"{BASE}/{path.split('/')[0]}/FeatureServer/{path.split('/')[1]}/query"
    rows, off = [], 0
    while True:
        d = get(u, {"f": "json", "where": "1=1", "outFields": fields, "returnGeometry": "false",
                    "orderByFields": oid, "resultOffset": off, "resultRecordCount": 2000})
        feats = d.get("features", [])
        if "error" in d:
            print(d); break
        rows += [f["attributes"] for f in feats]
        off += len(feats)
        if not feats or not d.get("exceededTransferLimit"):
            break
    json.dump(rows, open(out, "w"))
    print(path, len(rows))


# ---- cosa-agol: was cosa_agol_pull.py
def cmd_cosa_agol():
    """COSA AGOL Permits_Issued (CoSAGIS_Opendata) pull: permit fields + X/Y only (no contact names), OBJECTID ranges of 2000.
usage: sa_arcgis.py cosa-agol <out-dir>"""
    import hashlib, json, os, sys, time, urllib.parse, urllib.request
    OUT = sys.argv[1]; os.makedirs(f"{OUT}/pages", exist_ok=True)
    URL = "https://services.arcgis.com/g1fRTDLeMgspWrYp/arcgis/rest/services/Permits_Issued/FeatureServer/0/query"
    FIELDS = "OBJECTID,Permit_Type,Permit_Number,Work_Type,Address,Date_Issued,X_COORD,Y_COORD"
    def get(p):
        for a in range(6):
            try:
                b = urllib.request.urlopen(URL + "?" + urllib.parse.urlencode(p), timeout=90).read(); d = json.loads(b)
                if "error" in d: raise RuntimeError(d["error"])
                return b, d
            except Exception as e: print("retry", e, flush=True); time.sleep(5 * (a + 1))
        raise SystemExit("failed")
    _, st = get({"where": "1=1", "outStatistics": json.dumps([{"statisticType": "max", "onStatisticField": "OBJECTID", "outStatisticFieldName": "hi"}]), "f": "json"})
    hi = st["features"][0]["attributes"]["hi"]; rc = open(f"{OUT}/receipts.jsonl", "a"); n = 0
    for a in range(1, hi + 1, 2000):
        p = f"{OUT}/pages/{a}.json"
        if os.path.exists(p): n += len(json.load(open(p))["features"]); continue
        params = {"where": f"OBJECTID>={a} AND OBJECTID<{a + 2000}", "outFields": FIELDS, "returnGeometry": "false", "f": "json"}
        b, d = get(params)
        if d.get("exceededTransferLimit"): raise SystemExit(f"limit at {a}")
        open(p, "wb").write(b); n += len(d["features"])
        rc.write(json.dumps({"url": URL, "params": params, "status": 200, "sha256": hashlib.sha256(b).hexdigest(), "rows": len(d["features"]),
                             "file": os.path.basename(p), "fetched_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}) + "\n"); rc.flush()
        time.sleep(0.3)
    print("done", n, flush=True); open(f"{OUT}/DONE", "w").write(str(n))


COMMANDS = {
    'meta': meta._main,
    'dump': cmd_dump,
    'cosa-agol': cmd_cosa_agol,
}
HELP = {
    'meta': "meta <Service>...: every layer's name, count and fields",
    'dump': 'dump <Service/layer> <oidfield> <outfields> <outpath>: all rows of one layer',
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
