#!/usr/bin/env python3
"""Gap-investigation link rules (approved 2026-11-30), re-derived from the source snapshots. Stdlib only; python3 -I.
OSSF-PIP v1 needs duckdb and is built by build_ossf_pip_v1.py (gap-data venv).

PID-GROUP-RECHECK v1   a row a source left unlinked ONLY because its own exact parcel id was not in the old full-run
                       group (energov pid_not_in_full_run_group, county prop_id_not_in_group, City of Denton
                       site_apn_pid_not_in_group[; address...]) links to that parcel id when it is now a pID in
                       publish/county-v052/group. Never a parcel derived from an address or a DCAD number.
DAL-ADDR-CITYSUFFIX v1 dallas-addr-one-pid rows left not_in_roll: strip a trailing ", DALLAS, TX ..." and match the
                       whole street address exactly to ONE C20 pID; every ZIP printed for that street in the Dallas raw
                       permit files must equal that pID's situs ZIP (street-ZIP guard; no ZIP evidence -> not linked).
MYGOV-ADDR-CORE v1     Little Elm (C13) / Celina (C49) MyGov rows the source left unlinked: drop text before the first
                       house number, match number + street (directions and trailing suffixes removed) to exactly ONE
                       pID in the issuer city; a printed ZIP must agree. Rows the source flagged non_denton_address
                       are linked only when a ZIP is printed and agrees.

Each rule writes overlay snapshots (merge.py "overlay_of"): linked rows are copies of the base row with
parcel_identifier set and addr_one_pid {rule, ruleText, link_kind, derivedFrom{file,line,lineSha256}}.
Usage: build_gap_rules_v1.py [--write]
"""
import collections, csv, datetime, glob, hashlib, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
PP = os.path.dirname(HERE)
J = os.path.dirname(PP)
ROLL = os.path.join(J, "downloads", "dcad", "nightly-20261130", "nightly_appraisals.csv")
GROUP = os.path.join(J, "publish", "county-v052", "group")
WRITE = "--write" in sys.argv
T = {}
for _l in open(os.path.join(PP, "gap-buildings", "targets.jsonl")):
    _x = json.loads(_l); T[_x["pid"]] = _x.get("city")
GRP = {n[:-4] for n in os.listdir(GROUP) if n.endswith(".zip")}
SUMMARY = {}


def sha(line):
    return hashlib.sha256(line.rstrip("\n").encode()).hexdigest()


def write_overlay(name, base, rule, rows, n):
    tp = {r["parcel_identifier"] for r in rows if r["parcel_identifier"] in T}
    SUMMARY[name] = {"base": base, **n, "linkedRows": len(rows), "targetPids": len(tp),
                     "targetPidsByCity": dict(collections.Counter(T[p] for p in tp))}
    print(name, json.dumps(SUMMARY[name]))
    if not WRITE:
        return
    out = os.path.join(PP, "snapshots", name)
    os.makedirs(out, exist_ok=True)
    h = hashlib.sha256()
    with open(os.path.join(out, "linked-permits.jsonl.tmp"), "w") as w:
        for x in rows:
            s = json.dumps(x, sort_keys=True) + "\n"; w.write(s); h.update(s.encode())
    os.replace(os.path.join(out, "linked-permits.jsonl.tmp"), os.path.join(out, "linked-permits.jsonl"))
    for fn in ("candidates.jsonl", "unlinked-permits.jsonl"):
        open(os.path.join(out, fn), "w").close()
    json.dump({"jurisdictionKey": name, "kind": "relink-overlay", "overlayOf": base, "rule": rule,
               "builtBy": "merge/build_gap_rules_v1.py",
               "completedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
               "snapshotSha256": h.hexdigest(), "counts": SUMMARY[name]}, open(os.path.join(out, "summary.json"), "w"), indent=1)


def tag(r, rule, text, kind, fn, i, line, pid, **extra):
    return {**r, "parcel_identifier": pid, "unlinked_reason": None,
            "addr_one_pid": {"rule": rule, "ruleText": text, "link_kind": kind, "state": "linked", "pID": pid, **extra,
                             "derivedFrom": {"file": fn, "line": i, "lineSha256": sha(line)}}}


# ------------------------------------------------------------------ PID-GROUP-RECHECK v1
R2 = "PID-GROUP-RECHECK v1 (the source's own exact parcel id, left unlinked as not in the old full-run group, is a pID in the County v0.5.2 group)"
def pid_recheck():
    E = "energov/harvest/snapshot/"
    specs = [  # (base coverage source, file, reason predicate, own-parcel-id getter)
        ("energov-denton-county", E + "denton-county/unlinked-permits.jsonl"),
        ("energov-coppell", E + "coppell/unlinked-permits.jsonl"),
        ("energov-corinth", E + "corinth/unlinked-permits.jsonl"),
        ("energov-prosper", E + "prosper/unlinked-permits.jsonl"),
        ("energov-southlake", E + "southlake/unlinked-permits.jsonl"),
        ("denton-county-unincorporated", "snapshots/denton-county-unincorporated/unlinked-permits.jsonl"),
        ("denton-county-culverts", "snapshots/denton-county-culverts/unlinked-permits.jsonl"),
        ("city-of-denton-history", "snapshots/city-of-denton-history/unlinked-permits.jsonl"),
        ("city-of-denton-etrakit", "snapshots/city-of-denton-etrakit/unlinked-permits.jsonl"),
        ("city-of-denton-etrakit", "snapshots/city-of-denton-etrakit/candidates.jsonl"),
    ]
    by_base = collections.defaultdict(lambda: ([], collections.Counter()))
    for base, fn in specs:
        rows, n = by_base[base]
        p = os.path.join(PP, fn)
        if not os.path.exists(p):
            continue
        for i, line in enumerate(open(p), 1):
            r = json.loads(line); why = r.get("unlinked_reason") or ""
            if base.startswith("energov-"):
                ok, own = why == "pid_not_in_full_run_group", r.get("parcel_pid_candidate")
            elif base.startswith("denton-county-"):
                ok, own = why == "prop_id_not_in_group", r.get("prop_id_raw")
            else:  # City of Denton: DEN-APN / DEN-ETRAKIT-APN digits or R<digits>
                ok, own = why.split(";")[0] == "site_apn_pid_not_in_group", re.sub(r"^R", "", str(r.get("site_apn_raw") or "").strip().upper())
            if not ok:
                continue
            n["eligible"] += 1
            own = str(own or "").strip()
            if not own.isdigit() or own.startswith("0"):
                n["own_id_not_plain_digits"] += 1; continue
            if own not in GRP:
                n["still_not_in_group"] += 1; continue
            n["linked"] += 1
            rows.append(tag(r, "PID-GROUP-RECHECK v1", R2, "source_parcel_id", fn, i, line, own, priorReason=why))
    for base, (rows, n) in by_base.items():
        if rows or n:
            write_overlay(base + "-pid-group-recheck-v1", base, R2, rows, n)


# ------------------------------------------------------------------ DAL-ADDR-CITYSUFFIX v1
R3 = "DAL-ADDR-CITYSUFFIX v1 (trailing ', DALLAS, TX ...' removed; exact street address -> one C20 pID in DCAD nightly 2026-11-30; every ZIP printed for that street in the Dallas raw files equals the pID situs ZIP)"
def dal():
    def norm(a):
        a = re.sub(r",\s*DALLAS,\s*TX.*$", "", (a or "").upper()); return re.sub(r"\s+", " ", a).strip()
    roll, pz = collections.defaultdict(set), {}
    with open(ROLL, encoding="utf-8", errors="replace", newline="") as f:
        for r in csv.DictReader(f):
            if r["cityTaxingUnitCode"] == "C20":
                roll[re.sub(r"\s+", " ", r["situs_street_address"].upper()).strip()].add(r["pid"]); pz[r["pid"]] = r["situsZip"][:5]
    stz = collections.defaultdict(set)
    for f in glob.glob(os.path.join(PP, "opendata-dallas-fortworth", "raw", "dallas-building-permits-*.csv")):
        for r in csv.DictReader(open(f, encoding="utf-8", errors="replace")):
            a = norm(r.get("Street Address")); st = " ".join(a.split()[1:])
            if (r.get("Zip Code") or "").strip():
                stz[st].add(r["Zip Code"][:5])
    n, rows = collections.Counter(), []
    fn = "snapshots/dallas-addr-one-pid/unlinked-permits.jsonl"
    for line in open(os.path.join(PP, fn)):
        r = json.loads(line); ao = r.get("addr_one_pid") or {}
        if ao.get("state") != "not_in_roll":
            continue
        n["eligible"] += 1
        a = norm(r.get("address_raw")); ps = roll.get(a, set())
        if len(ps) != 1:
            n["roll_%s" % ("0" if not ps else "2+")] += 1; continue
        p = next(iter(ps)); z = stz.get(" ".join(a.split()[1:]), set())
        if not z:
            n["no_street_zip_evidence"] += 1; continue
        if not z <= {pz[p]}:
            n["street_zip_conflict"] += 1; continue
        if p not in GRP:
            n["pid_not_in_group"] += 1
        n["linked"] += 1
        d = ao["derivedFrom"]  # the base dallas line this overlay row copies
        rows.append({**{k: v for k, v in r.items() if k != "addr_one_pid"}, "parcel_identifier": p,
                     "addr_one_pid": {"rule": "DAL-ADDR-CITYSUFFIX v1", "ruleText": R3, "link_kind": "address", "state": "linked",
                                      "pID": p, "addressKey": a, "streetZips": sorted(z), "derivedFrom": d}})
    write_overlay("dallas-addr-cityfix-v1", "dallas", R3, rows, n)


# ------------------------------------------------------------------ MYGOV-ADDR-CORE v1
R4 = "MYGOV-ADDR-CORE v1 (text before the first house number dropped; number + street with directions/suffixes removed -> exactly one issuer-city pID in DCAD nightly 2026-11-30; printed ZIP agrees; non_denton_address rows need a printed agreeing ZIP)"
SUF = {"ST", "STREET", "DR", "DRIVE", "LN", "LANE", "RD", "ROAD", "CT", "COURT", "AVE", "AVENUE", "BLVD", "WAY", "PL", "PLACE", "TRL", "TRAIL",
       "CIR", "CIRCLE", "PKWY", "LOOP", "PATH", "RUN", "PASS", "XING", "CV", "TER", "HWY", "ROW", "GRV", "BND", "PT", "SQ", "WALK", "VW",
       "TRCE", "HTS", "GLN", "CRK", "RDG", "HOLW", "PARK", "CRES"}
DIRS = {"N", "S", "E", "W", "NE", "NW", "SE", "SW"}
def core(words):
    w = [x for x in words if x not in DIRS]
    while w and w[-1] in SUF:
        w = w[:-1]
    return " ".join(w)
def mygov():
    roll, pz = collections.defaultdict(lambda: collections.defaultdict(set)), {}
    with open(ROLL, encoding="utf-8", errors="replace", newline="") as f:
        for r in csv.DictReader(f):
            cu = r["cityTaxingUnitCode"]
            if cu in ("C49", "C13") and r["situsStreetNumb"]:
                roll[cu][(r["situsStreetNumb"].strip(), core(re.sub(r"[^A-Z0-9 ]", " ", (r["situsStreetName"] + " " + r["situsStreetSuff"]).upper()).split()))].add(r["pid"])
                pz[r["pid"]] = r["situsZip"][:5]
    for cu, base, fn in (("C49", "mygov-celina", "mygov/harvest/snapshot/celina/unlinked-permits.jsonl"),
                         ("C13", "mygov-little-elm", "mygov/harvest/snapshot/little-elm/unlinked-permits.jsonl")):
        n, rows = collections.Counter(), []
        for i, line in enumerate(open(os.path.join(PP, fn)), 1):
            r = json.loads(line); why = r.get("unlinked_reason") or (r.get("link") or {}).get("reason") or ""
            pis = r.get("parcel_id_in_source") or {}
            if isinstance(pis, dict) and pis.get("value"):
                n["source_shows_parcel_id"] += 1; continue
            a = ((r.get("location") or {}).get("address") or "").upper()
            main = a.split(",")[0]; zm = re.search(r"\b(7\d{4})\b", a); z = zm.group(1) if zm else None
            m = re.search(r"(?:^|\s)(\d{1,6})\s+([A-Z][A-Z0-9 ]*)$", main.strip())
            if not m:
                n[why + ":no_parse"] += 1; continue
            k = (m.group(1), core(m.group(2).split())); ps = roll[cu].get(k, set())
            if len(ps) != 1:
                n[why + ":roll_%s" % ("0" if not ps else "2+")] += 1; continue
            p = next(iter(ps))
            if z and pz.get(p) and z != pz[p]:
                n[why + ":zip_differs"] += 1; continue
            if why == "non_denton_address" and not z:
                n[why + ":no_zip_printed"] += 1; continue
            n[why + ":linked"] += 1; n["linked"] += 1
            rows.append(tag(r, "MYGOV-ADDR-CORE v1", R4, "address", fn, i, line, p, coreKey=" ".join(k), sourceZip=z, priorReason=why))
        write_overlay(base + "-addr-core-v1", base, R4, rows, n)


if __name__ == "__main__":
    pid_recheck(); dal(); mygov()
    if WRITE:
        json.dump(SUMMARY, open(os.path.join(HERE, "work", "gaprules", "build_gap_rules_v1-summary.json"), "w"), indent=1)
