#!/usr/bin/env python3
"""OSSF-PIP v1 (approved 2026-11-30): link a Denton County OSSF (septic) permit to the DCAD pID whose current parcel
polygon contains its point. Run with the gap-data venv (duckdb):  gap-data/.venv/bin/python3 -I build_ossf_pip_v1.py [--write]

Inputs: gap-data/tables/parcel_ossf.parquet (pid, ossf_permit, request = the OSSF_GC/MapServer/0 geojson query whose
point was joined to the parcel polygons), snapshots/denton-county-ossf/unlinked-permits.jsonl (the layer's rows),
DCAD certified permits (G01HD rows), the County v0.5.2 group.
Rule: the permit number's point lies in exactly ONE parcel polygon (one pid in the join), the number occurs exactly once
in the OSSF layer, and no DCAD G01HD row carries that number on any other pID (held otherwise). link_kind spatial.
Dates are copied only as the layer gives them; a year is never inferred from the YY- prefix of the number.
Writes snapshots/denton-county-ossf-pip-v1/ (a linked-only bulk snapshot; merge.py source denton-county-ossf-pip-v1).
"""
import collections, datetime, hashlib, json, os, re, sys
import duckdb
HERE = os.path.dirname(os.path.abspath(__file__))
PP = os.path.dirname(HERE)
J = os.path.dirname(PP)
PARQ = os.path.join(J, "gap-data", "tables", "parcel_ossf.parquet")
SRC = "snapshots/denton-county-ossf/unlinked-permits.jsonl"
RULE = ("OSSF-PIP v1 (OSSF permit point inside exactly one current DCAD parcel polygon; number unique in the OSSF layer; "
        "no DCAD G01HD row with the number on another pID; link_kind spatial)")
k = lambda s: re.sub(r"\s+", "", str(s or "")).upper()  # noqa: E731


def main():
    write = "--write" in sys.argv
    pp = collections.defaultdict(set); req = {}
    con = duckdb.connect()
    for p, n, rq in con.sql(f"select pid, ossf_permit, request from '{PARQ}'").fetchall():
        pp[k(n)].add(str(p)); req[(k(n), str(p))] = rq
    src = collections.defaultdict(list)
    for i, line in enumerate(open(os.path.join(PP, SRC)), 1):
        r = json.loads(line); src[k(r.get("permit_number_raw"))].append((i, line, r))
    dc = collections.defaultdict(set)
    for line in open(os.path.join(J, "downloads", "dcad-certified-json", "dcad-permits-2026.jsonl")):
        if '"G01HD"' not in line:
            continue
        r = json.loads(line)
        if r.get("issuer") == "G01HD":
            dc[k(r.get("permitNumber"))].add(str(r["pID"]))
    grp = {n[:-4] for n in os.listdir(os.path.join(J, "publish", "county-v052", "group")) if n.endswith(".zip")}
    T = {}
    for line in open(os.path.join(PP, "gap-buildings", "targets.jsonl")):
        x = json.loads(line); T[x["pid"]] = x.get("city")
    n = collections.Counter(); rows = []
    for num, ps in pp.items():
        if not num:
            n["blank_number"] += 1; continue
        if len(ps) != 1:
            n["held_point_in_multiple_parcels_or_number_repeated"] += 1; continue
        rs = src.get(num, [])
        if len(rs) != 1:
            n["held_number_not_unique_in_layer" if rs else "held_number_not_in_snapshot"] += 1; continue
        pid = next(iter(ps))
        if dc.get(num) and dc[num] != {pid}:
            n["held_dcad_g01hd_on_other_pid"] += 1; continue
        i, line, r = rs[0]
        n["linked_dcad_same_pid" if dc.get(num) else "linked_no_dcad_copy"] += 1
        if pid not in grp:
            n["linked_pid_not_in_group"] += 1
        rows.append({**r, "parcel_identifier": pid, "parcel_identifier_kind": "dcad_pid", "unlinked_reason": None,
                     "link_rule": "OSSF-PIP v1", "link_rule_version": RULE, "link_kind": "spatial",
                     "spatial_evidence": {"join_table": "gap-data/tables/parcel_ossf.parquet", "point_query": req.get((num, pid))},
                     "derived_from": {"file": SRC, "line": i, "lineSha256": hashlib.sha256(line.rstrip("\n").encode()).hexdigest()}})
    tp = {r["parcel_identifier"] for r in rows if r["parcel_identifier"] in T}
    summ = {**n, "linkedRows": len(rows), "targetPids": len(tp), "targetPidsByCity": dict(collections.Counter(T[p] for p in tp))}
    print(json.dumps(summ))
    if write:
        out = os.path.join(PP, "snapshots", "denton-county-ossf-pip-v1"); os.makedirs(out, exist_ok=True)
        h = hashlib.sha256()
        with open(os.path.join(out, "linked-permits.jsonl.tmp"), "w") as w:
            for x in rows:
                s = json.dumps(x, sort_keys=True) + "\n"; w.write(s); h.update(s.encode())
        os.replace(os.path.join(out, "linked-permits.jsonl.tmp"), os.path.join(out, "linked-permits.jsonl"))
        for fn in ("candidates.jsonl", "unlinked-permits.jsonl"):
            open(os.path.join(out, fn), "w").close()
        json.dump({"jurisdictionKey": "denton-county-ossf-pip-v1", "linkRule": RULE, "builtBy": "merge/build_ossf_pip_v1.py",
                   "completedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                   "snapshotSha256": h.hexdigest(), "counts": summ}, open(os.path.join(out, "summary.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
