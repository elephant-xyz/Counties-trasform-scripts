# usage: python3 summarize.py <recapture-dir>   (holds recapture-parcels.csv and out/<PARID>/)
import csv, gzip, json, os, re, collections, sys
base = sys.argv[1]
buckets = {r["parcel_id"]: r["bucket"] for r in csv.DictReader(open(f"{base}/recapture-parcels.csv"))}
agg = collections.defaultdict(collections.Counter)
dead_titles = collections.Counter()
for pid, b in buckets.items():
    d = f"{base}/out/{pid}"
    try:
        r = json.load(open(f"{d}/receipt.json"))
    except FileNotFoundError:
        agg[b]["missing"] += 1; continue
    agg[b][r["outcome"]] += 1
    if r["outcome"] == "captured":
        h = gzip.open(f"{d}/page.full.html.gz", "rt", encoding="utf-8").read()
        m = re.search(r'<table[^>]*id="[^"]*gvwSales[^"]*".*?</table>', h, re.S)
        rows = len(re.findall(r"<tr", m.group(0))) - 1 if m else 0
        agg[b]["sale_rows"] += rows
        agg[b]["parcels_with_sales"] += rows > 0
    else:
        dead_titles[(b, r["outcome"], r["title"][:70])] += 1
for b, c in agg.items(): print(b, dict(c))
for k, v in dead_titles.most_common(12): print(v, k)
