"""Re-link the Roanoke MyGov harvest snapshot (snapshot/roanoke-mygov, built by build_snapshot.py) with
ADDR-ONE-PID v1 (gap_lib.CityRoll, nightly-20261130, C17) and write snapshots/roanoke-mygov-lookup.
A row links only when ADDR-ONE-PID v1 gives exactly one C17 pID (printed ZIP must agree) and the harvester's own exact
situs link (if any) does not name a different pID. Source evidence (URLs, fetch time, response sha256) is kept as is."""
import json, os, re, sys, collections
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import gap_lib as G  # noqa: E402
JUR, CODE = "roanoke-mygov-lookup", "C17"
SRC = os.path.join(HERE, "snapshot", "roanoke-mygov")
ADDR = re.compile(r"^(?:Occupant\s+)?(.*?),\s*([A-Za-z .]+),\s*TX\s*(\d{5})?", re.I)


def main():
    roll = G.CityRoll({CODE})
    dcad = G.dcad_permit_numbers(CODE)
    remaining = set(json.load(open(os.path.join(G.PERMIT_PORTALS, "gap-buildings", "remaining-after-candrules.json")))["remaining"])
    rows = []
    for fn in ("linked-permits.jsonl", "unlinked-permits.jsonl"):
        for l in open(os.path.join(SRC, fn)):
            rows.append(json.loads(l))
    linked, unl, reasons = [], [], collections.Counter()
    for r in rows:
        raw = (r.get("location") or {}).get("address") or ""
        m = ADDR.match(raw)
        street, city, zip5 = (m.group(1), m.group(2).strip().upper(), m.group(3)) if m else (raw, None, None)
        r["permit_number_normalized"] = (r.get("permit_number") or "").strip().upper()
        r["source_url"] = "https://public.mygov.us/roanoke_tx/lookup (POST /oac/home/getLocationModuleProjects location_id=%s)" % (r.get("location") or {}).get("location_id")
        r["in_dcad_issuer_by_number"] = r["permit_number_normalized"] in dcad
        r["harvester_link"] = r.get("link")
        al = roll.link(street, CODE, zip5)
        r["addr_one_pid"] = {"rule": G.ADDR_ONE_PID, "status": al["status"], "key": al["key"], "pids": al["pids"]}
        own = r.get("parcel_identifier")
        r["parcel_identifier"] = None
        if city and city != "ROANOKE":
            reason = "non_roanoke_address"
        elif al["status"] != "linked":
            reason = {"no_address": "address_missing", "not_in_roll": "no_dcad_c17_situs_match",
                      "multiple_pids": "ambiguous_dcad_situs_match", "zip_differs": "zip_differs"}[al["status"]]
        elif own and str(own) != al["pid"]:
            reason = "harvester_link_disagrees"
        else:
            reason = None
            r.update(parcel_identifier=al["pid"], parcel_identifier_kind="dcad_pid", link_rule=G.ADDR_ONE_PID,
                     is_gap_target=al["pid"] in remaining)
            linked.append(r)
        if reason:
            r["unlinked_reason"] = reason
            reasons[reason] += 1
            unl.append(r)
    gained = sorted({r["parcel_identifier"] for r in linked} & remaining, key=int)
    src_sum = json.load(open(os.path.join(SRC, "summary.json")))
    st = sorted(r["dates"]["started"]["value"][:10] for r in rows if (r.get("dates") or {}).get("started", {}).get("value"))
    summary = {"routeKey": JUR, "adapterKey": "mygov-public-lookup-bulk-snapshot", "dcadIssuerCode": CODE,
               "sourceSystem": "mygov:roanoke_tx", "sourcePages": ["https://public.mygov.us/roanoke_tx/lookup"],
               "harvesterSummary": {k: src_sum.get(k) for k in ("counts", "coverage", "snapshotSha256", "completedAt")},
               "linkRule": G.ADDR_ONE_PID + "; harvester exact-situs pID must not disagree",
               "dcadRoll": {"file": G.NIGHTLY_1130, "sha256": roll.sha256},
               "counts": {"read": len(rows), "linked": len(linked), "candidates": 0, "unlinked": len(unl),
                          "unlinked_by_reason": dict(reasons),
                          "in_dcad_c17_by_exact_number": sum(1 for r in rows if r["in_dcad_issuer_by_number"]),
                          "linked_gap_targets_remaining": len(gained)},
               "gapTargetsGained": gained,
               "coverage": {"started_first": st[0] if st else None, "started_last": st[-1] if st else None},
               "knownGaps": ["Anonymous lookup is by address only; locations are enumerated from DCAD C17 street names "
                             "(capped searches split by house-number prefix); a permit at an address MyGov spells "
                             "differently may be missed", "No contractor, valuation or parcel id in the public lookup"]}
    d, s = G.write_snapshot(JUR, linked, [], unl, summary)
    print(json.dumps(s["counts"]), s["coverage"])


if __name__ == "__main__":
    main()
