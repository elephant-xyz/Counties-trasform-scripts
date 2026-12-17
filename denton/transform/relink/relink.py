#!/usr/bin/env python3
"""Apply ADDR-ONE-PID v1 to rows an existing snapshot left unlinked only for lack of a parcel id.
A row links when its exact normalized site address (etrakit-norm-v1) resolves to exactly one pID of the issuer's
cityTaxingUnitCode in the DCAD nightly roll 2026-11-30, and a printed ZIP agrees. Never guesses; rows that carried a
parcel id of their own (conflicts, other-county ids, pid not in group) are not touched.
Usage: relink.py <jurisdiction-key> [--write]   (python3 -I)"""
import hashlib, json, os, re, sys, datetime, collections
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import roll_index as R  # noqa: E402
PP = R.PP

ZIP_RE = re.compile(r"\b(\d{5})(?:-\d{4})?\s*$")


def zip_of(s):
    m = ZIP_RE.search(s or "")
    return m.group(1) if m else None


def first_line(s):
    return (s or "").replace("\r", "\n").split("\n")[0].strip()


def ex_etrakit(r):
    if r.get("linkStatus") == "linked":
        return None
    a = r.get("siteAddress") or r.get("listSiteAddress")
    return a, zip_of(r.get("siteCityStateZip")), r.get("unlinkedReason")


def ex_energov(r):
    raw = r.get("address_raw") or r.get("address_list_raw") or ""
    return first_line(raw), zip_of(raw.replace("\r", " ").replace("\n", " ")), r.get("unlinked_reason")


def ex_mygov(r):
    loc = (r.get("location") or {}).get("address") or ""
    street = loc.split(",")[0].strip()
    return street, zip_of(loc), (r.get("link") or {}).get("reason")


def ex_flat(r):
    a = r.get("address_raw") or ((r.get("addresses_raw") or [None])[0])
    return a, (r.get("zip_raw") or None) and str(r.get("zip_raw"))[:5], r.get("unlinked_reason")


E = "energov/harvest/snapshot/"
M = "mygov/harvest/snapshot/"
T = "etrakit/harvest/snapshot/"
SOURCES = {
    # key: (issuer, [files], extractor, eligible reasons (None = any reason not in SKIP))
    "fort-worth": ("C36", ["snapshots/fort-worth/candidates.jsonl", "snapshots/fort-worth/unlinked-permits.jsonl"], ex_flat,
                   {"situs_address_match_only_unique", "situs_address_match_only_ambiguous", "no_dcad_number"}),
    "dallas": ("C20", ["snapshots/dallas/candidates.jsonl"], ex_flat, {"situs_address_match_only_unique", "situs_address_match_only_ambiguous"}),
    "corinth-etrakit-legacy": ("C04", ["snapshots/corinth-etrakit-legacy/candidates.jsonl", "snapshots/corinth-etrakit-legacy/unlinked-permits.jsonl"], ex_flat, None),
    "the-colony": ("C03", [T + "the-colony/unlinked-permits.jsonl"], ex_etrakit, {"address_not_in_dcad_c03", "address_ambiguous_multiple_pids"}),
    "flower-mound": ("C07", [T + "flower-mound/linked-permits.jsonl"], ex_etrakit, None),
    "little-elm": ("C13", [M + "little-elm/unlinked-permits.jsonl"], ex_mygov, None),
    "celina": ("C49", [M + "celina/unlinked-permits.jsonl"], ex_mygov, None),
    "southlake": ("C37", [E + "southlake/unlinked-permits.jsonl"], ex_energov, {"address_only_no_parcel_id", "no_parcel_on_detail"}),
    "coppell": ("C21", [E + "coppell/unlinked-permits.jsonl"], ex_energov, {"no_parcel_on_detail"}),
    "prosper": ("C48", [E + "prosper/unlinked-permits.jsonl"], ex_energov, {"no_parcel_on_detail"}),
    "denton-county-energov": ("NONE", [E + "denton-county/unlinked-permits.jsonl"], ex_energov, {"no_parcel_on_detail"}),
    "corinth": ("C04", [E + "corinth/unlinked-permits.jsonl"], ex_energov, {"no_parcel_on_detail"}),
}
SKIP = {"conflicting_dcad_parcel", "parcel_format_not_dcad_pid", "pid_not_in_full_run_group", "pid_not_in_group",
        "dallas_base_number_collision", "dcad_permit_number_on_multiple_pids", "dcad_number_on_other_pid"}


def main():
    key = sys.argv[1]
    write = "--write" in sys.argv
    issuer, files, ex, elig = SOURCES[key]
    idx, tg = R.load(), R.targets()
    tcand = set(); n = collections.Counter(); tgain = collections.Counter(); tpids = set()
    linked, cands, unl = [], [], []
    for fn in files:
        for i, line in enumerate(open(os.path.join(PP, fn))):
            r = json.loads(line)
            got = ex(r)
            if got is None:
                continue
            a, z, why = got
            if why in SKIP or (elig is not None and why not in elig):
                n["not_eligible:%s" % why] += 1
                continue
            n["eligible"] += 1
            st, pid, c, k = R.resolve(idx, issuer, a, z)
            if issuer == "NONE" and st == "linked" and not z:
                st, pid = "zip_required_unincorporated", None
            n[st] += 1
            rel = {"rule": R.RULE, "roll": "DCAD nightly_appraisals.csv 2026-11-30", "issuerUnit": issuer,
                   "addressKey": k, "sourceAddress": a, "sourceZip": z, "priorReason": why, "state": st,
                   "derivedFrom": {"file": fn, "line": i + 1, "lineSha256": hashlib.sha256(line.rstrip("\n").encode()).hexdigest()}}
            if st == "linked":
                rel["pID"] = pid
                if pid in tg:
                    tpids.add(pid); tgain[tg[pid]["city"]] += 1
                linked.append({**r, "parcel_identifier": pid, "addr_one_pid": rel})
            elif st in ("multiple_pids", "zip_differs", "zip_required_unincorporated"):
                rel["candidatePids"] = c
                cands.append({**r, "addr_one_pid": rel})
            else:
                lp = R.loose_resolve(idx, issuer, k) if st == "not_in_roll" else []
                if len(lp) == 1:
                    rel["state"] = "candidate_suffix_missing_or_differs"; rel["candidatePids"] = lp
                    n["loose_candidate"] += 1
                    if lp[0] in tg:
                        tcand.add(lp[0])
                    cands.append({**r, "addr_one_pid": rel})
                else:
                    unl.append({**r, "addr_one_pid": rel})
    res = {"jurisdiction": key, "issuer": issuer, **n, "targetPermitsGained": dict(tgain), "targetPidsGained": len(tpids),
           "targetPidsByCity": dict(collections.Counter(tg[p]["city"] for p in tpids)), "targetCandidatePidsLoose": len(tcand - tpids)}
    print(json.dumps(res))
    if write:
        out = os.path.join(PP, "snapshots", key + "-addr-one-pid")
        os.makedirs(out, exist_ok=True)
        h = hashlib.sha256()
        for name, rows in (("linked-permits.jsonl", linked), ("candidates.jsonl", cands), ("unlinked-permits.jsonl", unl)):
            with open(os.path.join(out, name), "w") as w:
                for x in rows:
                    s = json.dumps(x, sort_keys=True) + "\n"; w.write(s); h.update(s.encode())
        now = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        json.dump({"jurisdictionKey": key + "-addr-one-pid", "kind": "relink-overlay",
                   "note": "Overlay on the source snapshot: every row here is a copy of a source row that the source left "
                           "unlinked; linked rows supersede the same source line (derivedFrom). Do not count both.",
                   "sourceFiles": files, "linkRule": R.RULE + ": exact normalized site address (etrakit-norm-v1) -> exactly one "
                   "pID with cityTaxingUnitCode=%s in the DCAD nightly roll; printed ZIP must agree" % issuer,
                   "completedAt": now, "snapshotSha256": h.hexdigest(),
                   "counts": {"linked": len(linked), "candidates": len(cands), "unlinked": len(unl), **{k2: v for k2, v in res.items() if isinstance(v, int)}},
                   "targets": {"pidsGained": len(tpids), "byCity": res["targetPidsByCity"], "candidatePidsOnlyLoose": res["targetCandidatePidsLoose"]}},
                  open(os.path.join(out, "summary.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
