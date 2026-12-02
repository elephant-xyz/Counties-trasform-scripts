"""Count distinct CaseIds captured per tenant vs reported total (list_full)."""
import json, sys, glob, os, collections
WD = os.environ["DALLAS_WORKDIR"]
for key in sys.argv[1:]:
    d = f"{WD}/captures/permits/{key}/list_full"
    ids, by = set(), collections.Counter()
    for ln in __import__("itertools").chain(*[open(x) for x in sorted(glob.glob(f"{d}/receipts*.jsonl"))]):
        r = json.loads(ln)
        if "search/search" not in r["url"]:
            continue
        res = json.load(open(f"{d}/{r['file']}")).get("Result") or {}
        rows = res.get("EntityResults") or []
        new = {x["CaseId"] for x in rows} - ids
        by[r["file"].split("_")[0]] += len(new); ids |= new
    tot = json.load(open(f"{d}/total_global.json"))["Result"]["TotalFound"]
    print(key, "reported", tot, "captured", len(ids), dict(by))
