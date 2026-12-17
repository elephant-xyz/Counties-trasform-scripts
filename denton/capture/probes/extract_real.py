"""Stream the DCAD 2026 certified Prodigy JSON export (one 21 GB array) and keep real-property records.
Writes data/extract/denton-2026-certified-real.jsonl.gz (one record per line, source fields verbatim) and stats."""
import sys, json, gzip, collections, hashlib
out = gzip.open(sys.argv[1], "wt", compresslevel=3)
stats = collections.Counter(); pids = collections.Counter()
KEEP = ["pID","pRollCorr","pVersion","pYear","propType","geometry","inactive","inactiveDt","inactiveReason","isUDI",
        "propertyLegalDescription","propertyIdentification","propertyCharacteristics","propertyProfile","situses",
        "deeds","taxingunits","owners","valuations","sales","permits"]
buf = None
for line in sys.stdin:
    if line.startswith(" {"):
        buf = ["{"]; continue
    if buf is not None and line.startswith(" }"):
        buf.append("}"); o = json.loads("".join(buf)); buf = None
        stats["records"] += 1; stats["propType_" + str(o.get("propType"))] += 1
        if o.get("propType") != "R": continue
        if o.get("inactive"): stats["real_inactive"] += 1
        if o.get("pRollCorr"): stats["real_rollcorr"] += 1
        pids[o["pID"]] += 1
        for ow in o.get("owners") or []:
            ow.pop("agents", None)
        for s in o.get("sales") or []:
            for k in [k for k in s if k.startswith(("finance", "char"))]: s.pop(k)
        out.write(json.dumps({k: o.get(k) for k in KEEP}, separators=(",", ":")) + "\n")
        stats["real_written"] += 1
        continue
    if buf is not None: buf.append(line)
out.close()
stats["real_distinct_pid"] = len(pids); stats["real_dup_pid_rows"] = sum(c - 1 for c in pids.values() if c > 1)
json.dump(stats, open(sys.argv[2], "w"), indent=1)
print(json.dumps(stats))
