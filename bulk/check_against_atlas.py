#!/usr/bin/env python3
"""Run the per-parcel handler on split zips with `elephant-cli package` and compare each result with the
published County group (same property CID? same County group CID? if not, which records differ).

Usage: check_against_atlas.py --zips <dir> --handler <handler.js> --cli <elephant-cli> --schema-cache <dir>
                              --target <published.ndjson> --out <dir> [--parcels <file>]

--target  published_base.py's output for the publication to compare with (e.g. Atlas 4c04533). A line without a
          county_group_cid (a group published in the linked layout, whose root cannot equal a packed one) is compared
          by content: the same property CID, the same entity CIDs and the same relationships (as unordered pairs).
Writes <out>/results.ndjson (one line per parcel) and <out>/summary.json. Runs offline.
"""
import argparse, collections, json, os, subprocess, sys, time, zipfile


def entity_class(rels):
    cls = {}
    for t, v in rels.items():
        a, b = t.split("_has_"); b = "address" if b == "mailing_address" else b
        for fr, to in (v if v and isinstance(v[0], list) else [v]):
            cls[fr] = a; cls[to] = b
    return cls


def pairs(v):
    return [] if v is None else v if v and isinstance(v[0], list) else [v]


def norm_rels(rels):
    """{type: [[from, to], ...]} from a packed group's relationships ({from, to} objects)."""
    out = {}
    for t, v in rels.items():
        if v is None: continue
        out[t] = [[x["from"], x["to"]] for x in v] if isinstance(v, list) else [v["from"], v["to"]]
    return out


def diff(produced, target):
    """Records only one side has, by class, and relationship types whose order or members differ."""
    pc, tc = entity_class(produced["relationships"]), entity_class(target["relationships"])
    pe, te = set(produced["entities"]), set(target["entities"])
    only_p = collections.Counter(pc.get(c, "?") for c in pe - te)
    only_t = collections.Counter(tc.get(c, "?") for c in te - pe)
    rel = {}
    for t in sorted(set(produced["relationships"]) | set(target["relationships"])):
        a, b = produced["relationships"].get(t), target["relationships"].get(t)
        if a != b:
            sa = sorted(map(tuple, a)) if a and isinstance(a[0], list) else a
            sb = sorted(map(tuple, b)) if b and isinstance(b[0], list) else b
            rel[t] = "order only" if sa == sb else "members"
    examples = []
    for c in sorted(te - pe)[:3]:
        cand = [x for x in pe - te if pc.get(x) == tc.get(c)]
        e = target["entities"][c]
        best = None
        for x in cand:
            p = produced["entities"][x]
            keys = sorted(k for k in set(e) | set(p) if e.get(k) != p.get(k))
            if best is None or len(keys) < len(best[1]): best = (x, keys)
        if best: examples.append({"class": tc.get(c), "atlas": {k: e.get(k) for k in best[1]},
                                  "produced": {k: produced["entities"][best[0]].get(k) for k in best[1]}})
        else: examples.append({"class": tc.get(c), "atlas_only": e})
    return {"only_produced": dict(only_p), "only_atlas": dict(only_t), "relationships": rel, "examples": examples}


def main(argv=None):
    ap = argparse.ArgumentParser()
    for k in ("zips", "handler", "cli", "schema-cache", "target", "out"): ap.add_argument("--" + k, required=True)
    ap.add_argument("--parcels")
    a = ap.parse_args(argv)
    os.makedirs(a.out, exist_ok=True)
    target = {}
    for line in open(a.target):
        r = json.loads(line); target[r["parcel_identifier"]] = r
    # parcel ID -> zip (a zip's name is the parcel ID made filesystem-safe; the ID itself is in its parcel.json)
    zips = {}
    for f in sorted(os.listdir(a.zips)):
        if f.endswith(".zip"):
            with zipfile.ZipFile(os.path.join(a.zips, f)) as z: zips[json.loads(z.read("parcel.json"))["request_identifier"]] = f
    wanted = [l.split("\t")[0].strip() for l in open(a.parcels) if l.strip()] if a.parcels else sorted(zips)
    counts = collections.Counter(); times = []
    with open(os.path.join(a.out, "results.ndjson"), "w") as res:
        for pid in wanted:
            out = os.path.join(a.out, "pkg", zips.get(pid, pid)[:-4] if pid in zips else pid)
            subprocess.run(["rm", "-rf", out])
            t0 = time.monotonic()
            p = subprocess.run([a.cli, "package", "--input-zip", os.path.join(a.zips, zips.get(pid, pid + ".zip")), "--handler", a.handler,
                                "--data-group", "County", "--output-dir", out, "--schema-cache", a.schema_cache, "--offline", "--json"],
                               capture_output=True, text=True)
            secs = time.monotonic() - t0; times.append(secs)
            r = {"parcel": pid, "seconds": round(secs, 3)}
            try: j = json.loads(p.stdout)
            except ValueError: j = {"ok": False, "error": (p.stdout + p.stderr)[-2000:]}
            t = target.get(pid)
            if not j.get("ok"):
                r.update(status="package_failed", error=j.get("error") or j.get("message") or json.dumps(j)[:2000])
            elif t is None:
                r.update(status="not_in_target")
            else:
                county = [g for g in j["groups"] if g["data_cid"] != j["property_cid"]]
                r["property_cid_match"] = j["property_cid"] == t["property_cid"]
                r["county_cid"] = county[0]["data_cid"] if county else None
                r["county_cid_match"] = r["county_cid"] == t["county_group_cid"]
                with zipfile.ZipFile(os.path.join(out, "hashed.zip")) as z:
                    g = json.loads(z.read(f"{j['property_cid']}/{r['county_cid']}.json"))
                produced = {"relationships": norm_rels(g["relationships"]), "entities": g["entities"]}
                if t.get("county_group_cid"):
                    r["status"] = "match" if r["property_cid_match"] and r["county_cid_match"] else "differs"
                else:
                    same = set(produced["entities"]) == set(t["entities"]) and all(
                        sorted(map(tuple, pairs(produced["relationships"].get(k)))) == sorted(map(tuple, pairs(t["relationships"].get(k))))
                        for k in set(produced["relationships"]) | set(t["relationships"]))
                    r["status"] = "match-content" if r["property_cid_match"] and same else "differs"
                if r["status"] == "differs":
                    r["diff"] = diff(produced, t)
            counts[r["status"]] += 1
            res.write(json.dumps(r) + "\n")
    times.sort()
    summary = {"parcels": len(wanted), "by_status": dict(counts),
               "package_seconds": {"median": times[len(times) // 2] if times else None, "p95": times[int(len(times) * 0.95)] if times else None,
                                   "max": times[-1] if times else None, "total": round(sum(times), 2)}}
    json.dump(summary, open(os.path.join(a.out, "summary.json"), "w"), indent=1)
    print(json.dumps(summary))


if __name__ == "__main__":
    main()
