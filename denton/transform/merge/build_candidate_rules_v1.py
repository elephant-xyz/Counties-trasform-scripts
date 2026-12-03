#!/usr/bin/env python3
"""Two user-approved candidate link rules (2026-11-30). Stdlib only; run with python3 -I.

COLONY-NOSFX v1  snapshots/the-colony-addr-one-pid candidates with state candidate_suffix_missing_or_differs:
                 link when house number + street name (direction prefix kept, street suffix ignored, units dropped)
                 resolves to exactly ONE pID with cityTaxingUnitCode C03 in the DCAD nightly roll 2026-11-30, and the
                 printed ZIP (if any) agrees. 2+ pIDs -> stays a candidate. Each row records the eTRAKiT suffix, the
                 DCAD suffix and suffix_state (missing | differs).
AUBREY-ETJ v1    snapshots/aubrey-govqa-permit-lists candidates: an Aubrey-issued permit whose exact normalized address
                 resolves to exactly ONE pID in the unincorporated roll (no city unit) and to NO pID inside C01, ZIP
                 agreeing when printed -> linked to that pID; issuer stays C01; parcel_outside_issuer_city: true.
                 Rows whose LOCATION fills the 28-character fixed-width column (possibly truncated) are not linked.

Writes overlay snapshots (merge.py "overlay_of"): every linked row is a copy of the source row with
parcel_identifier set and addr_one_pid.{rule, derivedFrom{file,line,lineSha256}} pointing at the line it replaces:
  snapshots/the-colony-nosfx-v1/   (overlay of etrakit-the-colony; derivedFrom = the base eTRAKiT line)
  snapshots/aubrey-etj-v1/         (overlay of aubrey-govqa-permit-lists; derivedFrom = its candidates.jsonl line)
Usage: build_candidate_rules_v1.py [--write]
"""
import collections, csv, datetime, hashlib, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
PP = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(PP, "etrakit", "harvest"))
import etrakit_lib as L  # noqa: E402
ROLL = os.path.join(PP, "..", "downloads", "dcad", "nightly-20261130", "nightly_appraisals.csv")
SUF = set(L.SUFFIX.values()) | set(L.SUFFIX.keys())
ZIP_RE = re.compile(r"\b(\d{5})(?:-\d{4})?\s*$")


def nosfx(k):
    t = k.split()
    if len(t) > 2 and t[-1] in SUF:
        return " ".join(t[:-1]), L.SUFFIX.get(t[-1], t[-1])
    return k, None


def load_roll():
    exact = collections.defaultdict(lambda: collections.defaultdict(set))
    loose = collections.defaultdict(lambda: collections.defaultdict(set))
    pzip, psuf = {}, {}
    with open(ROLL, newline="", encoding="cp1252", errors="replace") as f:
        for r in csv.DictReader(f):
            p = (r.get("pid") or "").strip()
            if not p.isdigit():
                continue
            pid = str(int(p)); unit = (r.get("cityTaxingUnitCode") or "").strip() or "NONE"
            pzip[pid] = (r.get("situsZip") or "").strip()[:5]
            psuf[pid] = (r.get("situsStreetSuff") or "").strip().upper() or None
            a = r.get("situs_street_address") or " ".join(x for x in (r.get(k, "").strip() for k in (
                "situsStreetNumb", "situsStreetPrefix", "situsStreetName", "situsStreetSuff")) if x)
            k = L.norm_address(a)
            if k:
                exact[unit][k].add(pid)
                loose[unit][nosfx(k)[0]].add(pid)
    return exact, loose, pzip, psuf


def targets():
    t = {}
    for line in open(os.path.join(PP, "gap-buildings", "targets.jsonl")):
        x = json.loads(line); t[x["pid"]] = x.get("city")
    return t


def write_snap(name, base, rule, rows, n, tg):
    out = os.path.join(PP, "snapshots", name)
    os.makedirs(out, exist_ok=True)
    h = hashlib.sha256()
    for fn, rr in (("linked-permits.jsonl", [r for r in rows if r[0] == "linked"]), ("candidates.jsonl", [r for r in rows if r[0] != "linked"])):
        with open(os.path.join(out, fn + ".tmp"), "w") as w:
            for _, x in rr:
                s = json.dumps(x, sort_keys=True) + "\n"; w.write(s); h.update(s.encode())
        os.replace(os.path.join(out, fn + ".tmp"), os.path.join(out, fn))
    open(os.path.join(out, "unlinked-permits.jsonl"), "w").close()
    json.dump({"jurisdictionKey": name, "kind": "relink-overlay", "overlayOf": base, "rule": rule,
               "note": "Overlay: each linked row is a copy of the source row named by addr_one_pid.derivedFrom and replaces it in "
                       "merge.py; candidates.jsonl keeps rows the rule did not link (review only).",
               "completedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
               "snapshotSha256": h.hexdigest(), "counts": dict(n), "targets": tg},
              open(os.path.join(out, "summary.json"), "w"), indent=1)


def main():
    write = "--write" in sys.argv
    exact, loose, pzip, psuf = load_roll()
    T = targets()
    # ---- COLONY-NOSFX v1
    R1 = "COLONY-NOSFX v1 (house number + street name incl. direction prefix, suffix ignored, units dropped -> exactly one C03 pID in DCAD nightly 2026-11-30; printed ZIP agrees)"
    n, rows, tp = collections.Counter(), [], set()
    for line in open(os.path.join(PP, "snapshots", "the-colony-addr-one-pid", "candidates.jsonl")):
        r = json.loads(line); a = r.get("addr_one_pid") or {}
        if a.get("state") != "candidate_suffix_missing_or_differs":
            continue
        n["rows"] += 1
        k = L.norm_address(a.get("sourceAddress") or r.get("siteAddress") or r.get("listSiteAddress"))
        if not k:
            n["no_address"] += 1; rows.append(("cand", r)); continue
        lk, ssuf = nosfx(k)
        pids = loose["C03"].get(lk) or set()
        if len(pids) != 1:
            n["kept_candidate_%s_pids" % ("0" if not pids else "2+")] += 1; rows.append(("cand", r)); continue
        pid = next(iter(pids))
        z = a.get("sourceZip")
        if z and pzip.get(pid) and z[:5] != pzip[pid]:
            n["kept_candidate_zip_differs"] += 1; rows.append(("cand", r)); continue
        dsuf = psuf.get(pid)
        state = "missing" if not ssuf else ("differs" if ssuf != L.SUFFIX.get(dsuf or "", dsuf) else "same_suffix_other_difference")
        n["linked"] += 1; n["linked_suffix_" + state] += 1
        if pid in T:
            tp.add(pid)
        rows.append(("linked", {**r, "parcel_identifier": pid, "addr_one_pid": {**a, "rule": "COLONY-NOSFX v1", "ruleText": R1,
                     "state": "linked", "pID": pid, "looseKey": lk, "suffix_state": state, "etrakit_suffix": ssuf, "dcad_suffix": dsuf}}))
    tg1 = {"pidsGained": len(tp), "byCity": dict(collections.Counter(T[p] for p in tp))}
    print("COLONY-NOSFX v1", json.dumps(dict(n)), json.dumps(tg1))
    if write:
        write_snap("the-colony-nosfx-v1", "etrakit-the-colony", R1, rows, n, tg1)
    # ---- AUBREY-ETJ v1
    R2 = "AUBREY-ETJ v1 (exact normalized site address -> exactly one unincorporated (no city unit) pID and none in C01, DCAD nightly 2026-11-30; printed ZIP agrees; issuer stays C01)"
    n, rows, tp = collections.Counter(), [], set()
    fn = "snapshots/aubrey-govqa-permit-lists/candidates.jsonl"
    for i, line in enumerate(open(os.path.join(PP, fn)), 1):
        r = json.loads(line); n["rows"] += 1
        raw = r.get("address_raw") or ""
        if len(raw.rstrip()) >= 28:
            n["kept_candidate_location_may_be_truncated"] += 1; rows.append(("cand", r)); continue
        k = L.norm_address(raw.split(",")[0])
        if not k:
            n["no_address"] += 1; rows.append(("cand", r)); continue
        inc, out = exact["C01"].get(k) or set(), exact["NONE"].get(k) or set()
        if inc:
            n["kept_candidate_also_in_c01"] += 1; rows.append(("cand", r)); continue
        if len(out) != 1:
            n["kept_candidate_%s_unincorporated_pids" % ("0" if not out else "2+")] += 1; rows.append(("cand", r)); continue
        pid = next(iter(out))
        m = ZIP_RE.search(raw.strip()); z = m.group(1) if m else None
        if z and pzip.get(pid) and z != pzip[pid]:
            n["kept_candidate_zip_differs"] += 1; rows.append(("cand", r)); continue
        dn = {str(x.get("pID")) for x in r.get("dcad_c01_matches") or []}
        n["linked"] += 1
        n["linked_dcad_number_%s" % ("none" if not dn else "agrees" if pid in dn else "other_pid")] += 1
        if pid in T:
            tp.add(pid)
        rows.append(("linked", {**r, "parcel_identifier": pid, "parcel_identifier_kind": "dcad_pid", "parcel_outside_issuer_city": True,
                                "addr_one_pid": {"rule": "AUBREY-ETJ v1", "ruleText": R2, "state": "linked", "pID": pid, "addressKey": k,
                                                 "sourceZip": z, "issuerUnit": "C01", "parcelUnit": "NONE", "parcel_outside_issuer_city": True,
                                                 "derivedFrom": {"file": fn, "line": i, "lineSha256": hashlib.sha256(line.rstrip("\n").encode()).hexdigest()}}}))
    tg2 = {"pidsGained": len(tp), "byCity": dict(collections.Counter(T[p] for p in tp))}
    print("AUBREY-ETJ v1", json.dumps(dict(n)), json.dumps(tg2))
    if write:
        write_snap("aubrey-etj-v1", "aubrey-govqa-permit-lists", R2, rows, n, tg2)


if __name__ == "__main__":
    main()
