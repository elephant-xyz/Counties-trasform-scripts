import collections, glob, json, os, sys
bulk = sys.argv[1]
parcels = collections.defaultdict(set); nulltype = collections.Counter()
for f in glob.glob(os.path.join(bulk, "*", "linked-permits.jsonl")):
    for line in open(f):
        r = json.loads(line)
        k = r["sourcePayload"]["sourceKey"]
        parcels[k].add(r["parcel_identifier"])
        if not (r["sourcePayload"].get("lexicon") or {}).get("improvement_type"): nulltype[k] += 1
print(json.dumps({"properties": {k: len(v) for k, v in parcels.items()}, "linked_type_null": nulltype}))
