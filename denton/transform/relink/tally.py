import collections, glob, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import roll_index as R
T = R.targets(); cnt = collections.Counter(r["city"] for r in T.values())
lk = collections.defaultdict(set); cd = collections.defaultdict(set)
for d in sorted(glob.glob(os.path.join(R.PP, "snapshots", "*-addr-one-pid")) + [os.path.join(R.PP, "snapshots", x) for x in ("lewisville-mgo-issued", "plano-bi-permits")]):
    name = os.path.basename(d)
    for l in open(os.path.join(d, "linked-permits.jsonl")):
        p = json.loads(l).get("parcel_identifier")
        if p in T: lk[p].add(name)
    for l in open(os.path.join(d, "candidates.jsonl")):
        r = json.loads(l)
        for p in (r.get("candidate_pids") or (r.get("addr_one_pid") or {}).get("candidatePids") or []):
            if p in T: cd[p].add(name)
by = collections.defaultdict(collections.Counter)
for p in lk: by[T[p]["city"]]["linked"] += 1
for p in set(cd) - set(lk): by[T[p]["city"]]["candidate_only"] += 1
src = collections.Counter(s for p in lk for s in lk[p])
print("total targets", len(T), "gained", len(lk), "candidate-only", len(set(cd) - set(lk)))
for c in sorted(by, key=lambda c: -cnt[c]): print(repr(c), cnt[c], dict(by[c]))
print(dict(src))
