#!/usr/bin/env python3
"""Verify a full LA run against its seed: receipts, hashes, transforms, validation proof.

Usage: python3 -I la-verify-run.py <seed.csv> <run-dir> <out-dir>
Writes <out-dir>/verify-summary.json and one <category>.txt list of AINs per problem category.
"""
import csv, hashlib, json, os, sys, glob
from collections import defaultdict
from multiprocessing import Pool

SEED, RUN, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
EXPECTED_VERSION = "la-assessor-v0.3.2"
os.makedirs(OUT, exist_ok=True)

def load_batches():
    ok = {}  # batch id -> (exit, set(ains), set(failed))
    for p in glob.glob(os.path.join(RUN, "validation", "b*.json")):
        try:
            b = json.load(open(p))
        except Exception:
            continue
        ok[b["id"]] = (b.get("exit"), set(b.get("ains", [])), set(b.get("failedAins", [])), b.get("transformVersion"))
    return ok

BATCHES = None

def init():
    global BATCHES
    BATCHES = load_batches()

def check(ain):
    d = os.path.join(RUN, "parcels", ain[:4], ain)
    rp = os.path.join(d, "receipt.json")
    if not os.path.exists(rp):
        return ain, "missing_receipt"
    try:
        r = json.load(open(rp))
    except Exception:
        return ain, "unreadable_receipt"
    if r.get("ain") != ain:
        return ain, "receipt_ain_mismatch"
    if r.get("status") != 200:
        return ain, "non_200"
    if r.get("transform") != "ok":
        return ain, "transform_not_ok"
    if r.get("transformVersion") != EXPECTED_VERSION:
        return ain, "wrong_transform_version"
    ip = os.path.join(d, "input.json")
    if not os.path.exists(ip):
        return ain, "missing_input"
    body = open(ip, "rb").read()
    if len(body) != r.get("bytes") or hashlib.sha256(body).hexdigest() != r.get("sha256"):
        return ain, "hash_mismatch"
    try:
        if json.loads(body)["Parcel"]["AIN"] != ain:
            return ain, "source_ain_mismatch"
    except Exception:
        return ain, "source_unparseable"
    zp = os.path.join(d, "transformed.zip")
    if not os.path.exists(zp) or os.path.getsize(zp) == 0:
        return ain, "missing_output"
    v = r.get("validation")
    if not v:
        return ain, "not_validated"
    b = BATCHES.get(v.get("batch"))
    if not b or ain not in b[1]:
        return ain, "validation_unconfirmed"
    if not v.get("ok") or b[0] != 0 or ain in b[2] or b[3] != EXPECTED_VERSION:
        return ain, "validation_failed"
    return ain, "ok"

def main():
    ains, seen, dupes = [], set(), []
    with open(SEED, newline="") as f:
        for row in csv.DictReader(f):
            a = row["parcel_id"]
            (dupes if a in seen else ains).append(a); seen.add(a)
    counts, lists = defaultdict(int), defaultdict(list)
    with Pool(12, initializer=init) as pool:
        for ain, cat in pool.imap_unordered(check, ains, chunksize=2000):
            counts[cat] += 1
            if cat != "ok":
                lists[cat].append(ain)
    # parcels on disk that are not in the seed
    extra = []
    for top in os.listdir(os.path.join(RUN, "parcels")):
        for a in os.listdir(os.path.join(RUN, "parcels", top)):
            if a not in seen:
                extra.append(a)
    for cat, l in lists.items():
        open(os.path.join(OUT, f"{cat}.txt"), "w").write("\n".join(sorted(l)) + "\n")
    if extra:
        open(os.path.join(OUT, "not_in_seed.txt"), "w").write("\n".join(sorted(extra)) + "\n")
    summary = {"seed_rows": len(ains) + len(dupes), "seed_unique": len(ains), "seed_duplicates": len(dupes),
               "categories": dict(sorted(counts.items())), "dirs_not_in_seed": len(extra)}
    json.dump(summary, open(os.path.join(OUT, "verify-summary.json"), "w"), indent=2)
    print(json.dumps(summary, indent=2))

if __name__ == "__main__":
    main()
