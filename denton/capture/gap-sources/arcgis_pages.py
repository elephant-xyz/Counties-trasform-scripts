#!/usr/bin/env python3
"""Page an anonymous public ArcGIS layer by OBJECTID ranges; save each raw JSON page + manifest (url, fetch time, sha256).
Usage: arcgis_pages.py <layer-url> <out-dir> [page=2000] [gap=1.3]   (python3 -I)"""
import datetime, hashlib, json, os, sys, time, urllib.parse, urllib.request
UA = "Mozilla/5.0 (Macintosh) public-records-research"


def get(url, params):
    u = url + "?" + urllib.parse.urlencode(params)
    for i in range(5):
        try:
            b = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=180).read()
            json.loads(b)
            return u, b
        except Exception as e:  # noqa: BLE001
            print("retry", i, e, flush=True); time.sleep(10 * (i + 1))
    raise SystemExit("failed " + u)


def main():
    layer, out = sys.argv[1], sys.argv[2]
    page = int(sys.argv[3]) if len(sys.argv) > 3 else 2000
    gap = float(sys.argv[4]) if len(sys.argv) > 4 else 1.3
    os.makedirs(out, exist_ok=True)
    _, b = get(layer + "/query", {"where": "1=1", "returnIdsOnly": "true", "f": "json"})
    ids = sorted(json.loads(b)["objectIds"])
    print("ids", len(ids), flush=True)
    man = open(os.path.join(out, "manifest.jsonl"), "w")
    n = 0
    for i in range(0, len(ids), page):
        lo, hi = ids[i], ids[min(i + page, len(ids)) - 1]
        time.sleep(gap)
        u, b = get(layer + "/query", {"where": "OBJECTID>=%d AND OBJECTID<=%d" % (lo, hi), "outFields": "*",
                                      "returnGeometry": "false", "orderByFields": "OBJECTID", "f": "json"})
        feats = json.loads(b).get("features", [])
        fn = "page_%07d_%07d.json" % (lo, hi)
        open(os.path.join(out, fn), "wb").write(b)
        n += len(feats)
        man.write(json.dumps({"file": fn, "url": u, "fetchedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                              "sha256": hashlib.sha256(b).hexdigest(), "rows": len(feats)}) + "\n"); man.flush()
    print("done rows", n, "of", len(ids), flush=True)


if __name__ == "__main__":
    main()
