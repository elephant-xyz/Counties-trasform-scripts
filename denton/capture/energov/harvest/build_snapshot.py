#!/usr/bin/env python3
"""Build the bulk permit snapshot for one or more EnerGov tenants.

  python3 -I build_snapshot.py <jur> [<jur> ...] [--root harvest/<jur>]

Reads harvest/<jur>/extracted/*.json, re-applies the exact-pID link rules against the
current DCAD extract and the full-run group (runs/full-2026-11/group/<pID>.zip), and writes

  snapshot/<jur>/linked-permits.jsonl     linked records (parcel_identifier = DCAD pID)
  snapshot/<jur>/unlinked-permits.jsonl   valid-unlinked records, each with unlinked_reason
  snapshot/<jur>/summary.json             jurisdictionKey, snapshotSha256, completedAt, counts, coverage

Kit v0.203.0 county-permit-adapter bulk snapshot layout. Never links by guess.
"""
import collections
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("egcommon", os.path.join(HERE, "egcommon.py"))
eg = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(eg)

DATE_FIELDS = ("application_date", "issued_date", "final_date", "expiration_date", "completion_date")


def build(jur, root=None, out_root=None):
    cfg = eg.TENANTS[jur]
    root = root or os.path.join(HERE, jur)
    out = os.path.join(out_root or os.path.join(HERE, "snapshot"), jur)
    os.makedirs(out, exist_ok=True)
    dcad = eg.Dcad(cfg["issuers"])
    group = eg.group_pids()
    state = json.load(open(os.path.join(root, "state.json")))
    paths = {k: os.path.join(out, f"{k}.jsonl") for k in ("linked-permits", "unlinked-permits")}
    fh = {k: open(p + ".tmp", "w") for k, p in paths.items()}
    counts = collections.Counter()
    reasons = collections.Counter()
    xcheck = collections.Counter()
    states = collections.defaultdict(collections.Counter)
    cov = collections.defaultdict(lambda: [None, None])
    seen = set()
    ex_dir = os.path.join(root, "extracted")
    for fn in sorted(os.listdir(ex_dir)):
        if not fn.endswith(".json"):
            continue
        rec = json.load(open(os.path.join(ex_dir, fn)))
        cid = rec["source"]["caseId"]
        if cid in seen:
            raise SystemExit(f"duplicate CaseId {cid}")
        seen.add(cid)
        rec = eg.link(jur, rec, dcad, group)
        xcheck[rec["dcad_crosscheck"].get("state")] += 1
        if rec["dcad_crosscheck"].get("conflict"):
            xcheck["conflict:" + rec["dcad_crosscheck"]["conflict"]] += 1
        for k in DATE_FIELDS:
            d = rec.get(k) or {}
            states[k][d.get("evidence_state")] += 1
            if d.get("value"):
                lo, hi = cov[k]
                v = d["value"]
                cov[k] = [v if lo is None or v < lo else lo, v if hi is None or v > hi else hi]
        states["contractor"][rec.get("contractor_evidence_state")] += 1
        states["inspections"][rec.get("inspections_evidence_state")] += 1
        states["valuation"][(rec.get("valuation") or {}).get("evidence_state")] += 1
        states["status"][(rec.get("status") or {}).get("evidence_state")] += 1
        if rec["parcel_identifier"]:
            counts["linked"] += 1
            fh["linked-permits"].write(json.dumps(rec, sort_keys=True, default=str) + "\n")
        else:
            counts["unlinked"] += 1
            reasons[rec["unlinked_reason"]] += 1
            fh["unlinked-permits"].write(json.dumps(rec, sort_keys=True, default=str) + "\n")
    for f in fh.values():
        f.close()
    for k, p in paths.items():
        os.replace(p + ".tmp", p)
    st = collections.Counter()
    st_dir = os.path.join(root, "status")
    for fn in os.listdir(st_dir):
        if fn.endswith(".json"):
            st[json.load(open(os.path.join(st_dir, fn))).get("state")] += 1
    sel = state.get("selection") or {}
    summary = {
        "jurisdictionKey": jur, "jurisdictionName": cfg["jurisdictionName"], **eg.COUNTY,
        "adapterKey": "tyler-civic-access", "kit": eg.KIT_VERSION, "normalizationVersion": eg.NORMALIZATION_VERSION,
        "source": {"base": cfg["base"], "tenantName": cfg["tenantName"], "dcadIssuers": cfg["issuers"],
                   "dcadExtract": eg.DCAD_PERMITS, "dcadExtractSha256": eg.sha256_file(eg.DCAD_PERMITS)},
        "snapshotSha256": eg.sha256_file(paths["linked-permits"]),
        "unlinkedSha256": eg.sha256_file(paths["unlinked-permits"]),
        "completedAt": eg.utcnow(),
        "harvestCompletedAt": state.get("completedAt"),
        "harvestPhase": state.get("phase"),
        "counts": {"portal_rows_enumerated": state.get("reconcile", {}).get("sumOfWindows"),
                   "portal_unfiltered_total": state.get("reconcile", {}).get("unfilteredTotalEnd"),
                   "selected_denton_county": sel.get("selected"),
                   "selected_by_reason": sel.get("selected_by_reason"),
                   "excluded_by_reason": sel.get("excluded_by_reason"),
                   "detail_status": dict(st),
                   "extracted": len(seen), "linked": counts["linked"], "unlinked": counts["unlinked"],
                   "unlinked_by_reason": dict(sorted(reasons.items())),
                   "dcad_crosscheck": dict(sorted(xcheck.items(), key=lambda x: str(x[0])))},
        "coverage": {k: {"first": v[0], "last": v[1]} for k, v in cov.items()},
        "fieldEvidenceStateCounts": {k: {str(a): b for a, b in v.items()} for k, v in sorted(states.items())},
        "notes": ["dates are detail UTC values converted to America/Chicago dates; none synthesized",
                  "contractors come only from contractor-role contacts; no license is written",
                  "address matches only selected detail candidates; they never create a link",
                  "conflicts with DCAD are marked, never merged"],
    }
    eg.write_json(os.path.join(out, "summary.json"), summary)
    print(json.dumps({"jurisdiction": jur, "counts": summary["counts"], "coverage": summary["coverage"]}, indent=1, default=str))
    return summary


if __name__ == "__main__":
    args = sys.argv[1:]
    root = None
    if "--root" in args:
        i = args.index("--root")
        root = os.path.abspath(args[i + 1])
        del args[i:i + 2]
    for j in args:
        build(j, root=root, out_root=os.path.join(os.path.dirname(root), "snapshot") if root else None)
