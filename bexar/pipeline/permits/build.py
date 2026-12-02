"""Permits part 8 build (Atlas 263): staged-sources config, the schema cache, the conversion driver and the published
tables with the Oracle removals.
usage: build.py <subcommand> <args>"""
import sys


# ---- sources: was p8_sources.py
def cmd_sources():
    """Part 8: staged-sources config for the gap sources over merged #257 (Oracle rulings 2026-12-02).
Writes $BEXAR_DATA_DIR/converted12/_work/{staged-sources-8.json, bh_gap_new_p8.jsonl, bh_new_p8.jsonl, bh_3704_p8.jsonl}."""
    import hashlib, json, os

    DATA_DIR = os.environ["BEXAR_DATA_DIR"]
    IN_DIR = os.environ["BEXAR_IN_DIR"]
    H = os.path.expanduser("~"); N = f"{IN_DIR}/next"; W = f"{DATA_DIR}/converted12/_work"
    sha = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
    upd = {x["permit_number"]: x for x in map(json.loads, open(f"{N}/gaps4/bh/bh_updates.jsonl"))}

    # BH packets: 3049 (staged gap) gets its printed final inspection date (Oracle: 2017-03-31, 4-24-2017 packet p.195)
    n_set = 0
    with open(f"{W}/bh_gap_new_p8.jsonl", "w") as f:
        for r in map(json.loads, open(f"{N}/gaps2/bh/staged/bh_gap_new.jsonl")):
            u = upd.get(r["permit_number"])
            if u and u["target"] == "staged_gap":
                r["final_inspection_date"] = u["final_inspection_date"]; n_set += 1
            f.write(json.dumps(r) + "\n")
    assert n_set == 1, n_set

    # BH new permits (inspection / CO lines): prestaged shape
    with open(f"{W}/bh_new_p8.jsonl", "w") as f:
        for r in map(json.loads, open(f"{N}/gaps4/bh/bh_new.jsonl")):
            f.write(json.dumps({"bcad_prop_id": r["bcad_property_id"], "rule": r["link_method"],
                                "property_improvement": {**r["property_improvement"], "permit_required": True}}) + "\n")

    # BH 3704 (#257 record): the published record with final_inspection_date set; `build.py pub-tables` drops the original
    rep = json.load(open(f"{W}/bh-replaced.json"))
    assert len(rep) == 1 and rep[0]["record"]["permit_number"] == "3704"
    rec = {k: v for k, v in rep[0]["record"].items() if k not in ("cid", "property_cid", "data_group_cid") and v is not None}
    rec["source_http_request"] = json.loads(rec["source_http_request"])
    rec["final_inspection_date"] = upd["3704"]["final_inspection_date"]
    with open(f"{W}/bh_3704_p8.jsonl", "w") as f:
        f.write(json.dumps({"bcad_prop_id": rep[0]["pid"], "rule": "bh-final-inspection-update", "property_improvement": rec}) + "\n")

    # RRC W-1 detail pages: the lexicon url pattern has no query string; the query goes to multiValueQueryString (as Lytle)
    import urllib.parse
    with open(f"{W}/rrc_p8.jsonl", "w") as f:
        for r in map(json.loads, open(f"{N}/rrc-recent/rrc_recent_staged.jsonl")):
            u = r["property_improvement"]["source_http_request"]["url"]
            base, q = u.split("?", 1)
            r["property_improvement"]["source_http_request"] = {"method": "GET", "url": base,
                "multiValueQueryString": {k: [v] for k, v in urllib.parse.parse_qsl(q, keep_blank_values=True)}}
            f.write(json.dumps(r) + "\n")

    pre = [("fair-oaks-ranch-1345", f"{N}/gaps2/for/fair_oaks_ranch_1345.jsonl"),
           ("bexar-ossf-delta-20261202", f"{N}/ossf/delta-20261202/bexar-ossf-ossf_delta.jsonl"),
           ("cosa-demo-permits", f"{N}/gaps3/demo_staged.jsonl"),
           ("tceq-pst", f"{N}/gaps3/pst_staged.jsonl"),
           ("rrc-w1-live", f"{W}/rrc_p8.jsonl"),
           ("balcones-heights-finals", f"{W}/bh_new_p8.jsonl"),
           ("balcones-heights-3704-final", f"{W}/bh_3704_p8.jsonl")]
    if os.path.getsize(f"{N}/ossf/daily/ossf_daily_staged.jsonl"):
        pre.append(("bexar-ossf-daily", f"{N}/ossf/daily/ossf_daily_staged.jsonl"))
    conv = json.load(open(f"{N}/gaps2/converse/sources.json"))["converse-smartgov"]
    conv["published_pi"] = f"{DATA_DIR}/atlas/pi257"
    cfg = {
        "prestaged": {"files": [{"source": s, "path": p, "sha256": sha(p)} for s, p in pre]},
        "balcones-heights-packets": {"permits": f"{W}/bh_gap_new_p8.jsonl", "receipts": f"{N}/gaps2/bh/raw/bh/packets/receipts.jsonl"},
        "mgo": {"cities": [{"name": "Helotes", "prefix": "HEL", "links": f"{N}/mgo-helotes/p7/links.jsonl",
                            "receipts": f"{N}/mgo-helotes/x/raw/helotes/receipts-helotes.jsonl", "raw": f"{N}/mgo-helotes/x/raw/helotes"}]},
        "converse-smartgov": conv,
    }
    json.dump(cfg, open(f"{W}/staged-sources-8.json", "w"), indent=1)
    print(json.dumps({k: (v if k != "prestaged" else [x["source"] for x in v["files"]]) for k, v in cfg.items()})[:1500])


# ---- schema-cache: was mk_schema_cache.py
def cmd_schema_cache():
    """Build a schema cache for a lexicon manifest: copy an existing cache, add the manifest, fetch every
referenced schema CID that is missing (pinata, then filebase, ipfs.io), and CID-verify every file.
Usage: python3 -I build.py schema-cache <base-cache> <manifest.json> <out-dir>"""
    import base64, hashlib, json, os, shutil, sys, time, urllib.request

    base, manifest, out = sys.argv[1:4]
    GW = ["https://gateway.pinata.cloud", "https://ipfs.filebase.io", "https://ipfs.io"]


    def ok(cid, data):
        raw = base64.b32decode(cid[1:].upper() + "=" * (-len(cid[1:]) % 8))
        return raw[:4] == b"\x01\x55\x12\x20" and raw[4:] == hashlib.sha256(data).digest()


    def fetch(cid):
        for _ in range(4):
            for g in GW:
                try:
                    d = urllib.request.urlopen(f"{g}/ipfs/{cid}", timeout=40).read()
                    if ok(cid, d):
                        return d
                except Exception as e:
                    print("  ", g, cid, e, file=sys.stderr)
            time.sleep(10)
        raise SystemExit(f"cannot fetch {cid}")


    def refs(x):
        if isinstance(x, dict):
            for k, v in x.items():
                if k in ("cid", "ipfsCid") and isinstance(v, str) and v.startswith("bafkrei"):
                    yield v
                else:
                    yield from refs(v)
        elif isinstance(x, list):
            for v in x:
                yield from refs(v)


    if os.path.exists(out):
        raise SystemExit(f"{out} exists")
    shutil.copytree(base, out, copy_function=shutil.copyfile)
    os.chmod(out, 0o755)
    shutil.copyfile(manifest, os.path.join(out, "manifest.json"))
    todo = list(refs(json.load(open(manifest))))
    seen, added = set(), []
    while todo:
        c = todo.pop()
        if c in seen:
            continue
        seen.add(c)
        p = os.path.join(out, c + ".json")
        if not os.path.exists(p):
            open(p, "wb").write(fetch(c))
            added.append(c)
        d = open(p, "rb").read()
        if not ok(c, d):
            raise SystemExit(f"bad hash {c}")
        todo.extend(refs(json.loads(d)))
    for f in os.listdir(out):
        if f.startswith("baf") and not ok(f[:-5], open(os.path.join(out, f), "rb").read()):
            raise SystemExit(f"bad hash {f}")
    print(json.dumps({"out": out, "reachable": len(seen), "added": added, "files": len(os.listdir(out)),
                      "manifest_sha256": hashlib.sha256(open(manifest, "rb").read()).hexdigest()}))


# ---- drive: was drive.py
def cmd_drive():
    """Parallel conversion of the prepared permit zips with the runner's own batch code.

Reuses bexar-convert/runner/convert.py: process_batch (convert_one per item, one online
`elephant-cli validate` per batch, one ZIP per valid property under converted/<track>/props/)
and Track (ledger.jsonl resume, errors.jsonl, HALTED.json at > 0.1 % errors). Skips the runner's
main(), which pins the macOS binary's sha256 and caps workers at 8.

Usage: build.py drive <track> [--workers N] [--batch B] [--limit N]
"""
    import argparse, concurrent.futures as cf, json, os, sys, time

    RUNNER = os.path.expandvars("$BEXAR_CONVERT_DIR/runner")
    sys.path.insert(0, RUNNER)
    import convert as C  # noqa: E402


    def main():
        ap = argparse.ArgumentParser()
        ap.add_argument("track")
        ap.add_argument("--workers", type=int, default=os.cpu_count())
        ap.add_argument("--batch", type=int, default=50)
        ap.add_argument("--limit", type=int, default=0)
        ap.add_argument("--prepared", help="prepared ZIP dir (default <runner WORK>/<track>/prepared)")
        a = ap.parse_args()
        os.makedirs(C.OUT, exist_ok=True)
        C.LOG = open(os.path.join(C.OUT, "runner.log"), "a", buffering=1)
        missing = C.pin_cache()
        if missing:
            sys.exit(f"pinned schema cache lacks {len(missing)} schemas")
        T = C.Track(a.track)
        if T.halted:
            sys.exit(f"{a.track} HALTED: {T.halted}")
        pdir = a.prepared or os.path.join(C.WORK, a.track, "prepared")
        items = [{"id": f[:-4], "zip": os.path.join(pdir, f)} for f in sorted(os.listdir(pdir))
                 if f.endswith(".zip") and f[:-4] not in T.done]
        if a.limit:
            items = items[:a.limit]
        batches = [items[i:i + a.batch] for i in range(0, len(items), a.batch)]
        print(f"{C.iso()} {a.track}: {len(T.done)} already done, {len(items)} to do in {len(batches)} batches, "
              f"{a.workers} workers", flush=True)
        t0, n, seq = time.time(), 0, 0
        retry = []
        with cf.ProcessPoolExecutor(max_workers=a.workers) as ex:
            futs = {}
            queue = list(batches)
            while queue or futs or retry:
                if not queue and retry and not futs:
                    time.sleep(30); queue, retry = retry, []
                while queue and len(futs) < a.workers * 2 and not T.halted:
                    b = queue.pop(0); seq += 1
                    stage = os.path.join(C.OUT, "_stage.noindex", a.track, f"d{os.getpid()}-{seq}")
                    futs[ex.submit(C.process_batch, a.track, b, stage)] = b
                if not futs:
                    if T.halted:
                        break
                    continue
                done, _ = cf.wait(list(futs), return_when=cf.FIRST_COMPLETED)
                for f in done:
                    b = futs.pop(f)
                    try:
                        res = f.result()
                    except Exception as e:
                        print(f"{C.iso()} batch crashed {e!r}; retried", flush=True); retry.append(b); continue
                    if res.get("retry"):
                        print(f"{C.iso()} batch retry: {res.get('reason')}", flush=True); retry.append(b); continue
                    for rid, r in res["results"].items():
                        T.record(rid, r); n += 1
                    T.check_halt()
                    if T.halted:
                        print(f"{C.iso()} HALTED {T.halted}", flush=True)
                if time.time() - getattr(main, "last", 0) > 60 or not (queue or futs):
                    main.last = time.time()
                    el = time.time() - t0
                    print(f"{C.iso()} {n}/{len(items)} in {el:.0f}s ({n / max(el, 1):.1f}/s) counts {dict(T.counts)}", flush=True)
        print(json.dumps({"track": a.track, "counts": dict(T.counts), "error_rows": T.error_rows,
                          "halted": bool(T.halted), "seconds": round(time.time() - t0)}), flush=True)
        sys.exit(3 if T.halted else 0)


    if __name__ == "__main__":
        main()


# ---- pub-tables: was p8_pub_tables.py
def cmd_pub_tables():
    """Part 8: the published PI tables the builds dedupe against = merged #257 (pi-pr7 tables) minus the rows the
Oracle rulings take off (published_remove_shared_campus + published_remove, matched as sa_legal_relink.py final-stage does:
San Antonio legacy records by (permit number, parcel id)). One row per (property, record) from
property_has_property_improvement, so shared records count on every property.
Writes:
  $BEXAR_DATA_DIR/atlas/pi257/{property_improvement,parcel}.parquet      (staged-sources BEXAR_PUBLISHED_PI_DIR, converse)
  $BEXAR_DATA_DIR/atlas/county8/  = county7 links + pi_property_improvement.parquet (sa-permits dedupe)
  $BEXAR_DATA_DIR/converted12/_work/drop-published-permits.tsv          (finalize --drop-published-permits)
"""
    import collections, json, os
    import pyarrow as pa, pyarrow.parquet as pq, pyarrow.compute as pc

    DATA_DIR = os.environ["BEXAR_DATA_DIR"]
    IN_DIR = os.environ["BEXAR_IN_DIR"]
    H = os.path.expanduser("~"); N = f"{IN_DIR}/next"; SA = "legacypermitdataportal.sanantonio.gov"
    T = f"{DATA_DIR}/converted11/publish/pi-pr7/tables"
    R = json.load(open(f"{N}/legal-relink-prov/run/oracle/rulings.json"))
    camp = {(x["permit_number"], x["pid"]) for x in R["published_remove_shared_campus"]["rows"]}
    prem = {(x["permit"], x["pid"]) for x in R["published_remove"]}
    # Oracle ruling 3 (BH): published records that get a final_inspection_date are dropped here and re-added by the
    # staged-sources track (prestaged bh-updates) with the date set; matched by number on Balcones Heights packet URLs.
    BH = "bhtx.gov/"
    replace = {x["permit_number"] for x in map(json.loads, open(f"{N}/gaps4/bh/bh_updates.jsonl")) if x["target"] == "base_257"}

    par = pq.read_table(f"{T}/parcel", columns=["property_cid", "parcel_identifier"])
    c2p = dict(zip(par["property_cid"].to_pylist(), map(str, par["parcel_identifier"].to_pylist())))
    pi = pq.read_table(f"{T}/property_improvement")
    idx = {c: i for i, c in enumerate(pi["cid"].to_pylist())}
    nums = pi["permit_number"].to_pylist(); rids = pi["request_identifier"].to_pylist(); shr = pi["source_http_request"].to_pylist()
    rel = pq.read_table(f"{T}/property_has_property_improvement", columns=["to_cid", "property_cid"]).to_pydict()

    take, pcs, drops, removed, replaced = [], [], set(), collections.Counter(), []
    for to, prop in zip(rel["to_cid"], rel["property_cid"]):
        i = idx[to]; n = str(nums[i] or rids[i]).strip(); p = c2p[prop]
        if SA in (shr[i] or "") and ((n, p) in camp or (n, p) in prem):
            removed["campus" if (n, p) in camp else "published_remove"] += 1
            drops.add((p, str(nums[i]).strip()))
            continue
        if BH in (shr[i] or "") and n in replace:
            removed["bh_replace"] += 1; drops.add((p, n)); replaced.append({"pid": p, "record": pi.slice(i, 1).to_pylist()[0]})
            continue
        take.append(i); pcs.append(prop)
    full = pi.take(pa.array(take)).set_column(pi.schema.get_field_index("property_cid"), "property_cid", pa.array(pcs))
    kept_props = set(pcs)

    os.makedirs(f"{DATA_DIR}/atlas/pi257", exist_ok=True)
    pq.write_table(full.select(["permit_number", "request_identifier", "source_http_request", "permit_issue_date", "property_cid"]),
                   f"{DATA_DIR}/atlas/pi257/property_improvement.parquet")
    pq.write_table(par.filter(pc.is_in(par["property_cid"], pa.array(sorted(kept_props)))),
                   f"{DATA_DIR}/atlas/pi257/parcel.parquet")
    C7, C8 = f"{DATA_DIR}/atlas/county7", f"{DATA_DIR}/atlas/county8"
    os.makedirs(C8, exist_ok=True)
    for f in os.listdir(C7):
        if f != "pi_property_improvement.parquet" and not os.path.exists(f"{C8}/{f}"):
            os.symlink(f"{C7}/{f}", f"{C8}/{f}")
    pq.write_table(full, f"{C8}/pi_property_improvement.parquet")
    os.makedirs(f"{DATA_DIR}/converted12/_work", exist_ok=True)
    with open(f"{DATA_DIR}/converted12/_work/drop-published-permits.tsv", "w") as f:
        for p, n in sorted(drops):
            f.write(f"{p}\t{n}\n")
    json.dump(replaced, open(f"{DATA_DIR}/converted12/_work/bh-replaced.json", "w"), indent=1)
    print(json.dumps({"rows_in": len(rel["to_cid"]), "rows_kept": len(take), "removed": dict(removed), "drop_lines": len(drops),
                      "properties_before": len(set(rel["property_cid"])), "properties_after": len(kept_props)}))


COMMANDS = {
    'sources': cmd_sources,
    'schema-cache': cmd_schema_cache,
    'drive': cmd_drive,
    'pub-tables': cmd_pub_tables,
}
HELP = {
    'sources': 'write the part-8 staged-sources config and the BH gap inputs',
    'schema-cache': '<base-cache> <manifest.json> <out-dir>: CID-verified schema cache',
    'drive': '<track> [--workers N] [--batch B] [--limit N] [--prepared DIR]: parallel conversion',
    'pub-tables': 'the published tables with the Oracle rulings taken off',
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
