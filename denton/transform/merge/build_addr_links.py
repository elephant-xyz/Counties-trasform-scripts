#!/usr/bin/env python3
"""ADDR-ONE-PID v1 for eTRAKiT snapshots (2026-11-30). Stdlib only; run with python3 -I.

A permit its snapshot left unlinked only because the source gave no usable parcel id is linked when its exact
normalized site address (etrakit_lib.norm_address: number + street, units dropped) resolves to exactly ONE pID in
the DCAD nightly roll for the portal's city (cityTaxingUnitCode = issuer), and, when the source prints a ZIP, the
pID's situs ZIP is the same. Kit: "resolve the address to one official county parcel; never guess."
Rows whose source showed a parcel id in another format (it may be another county's parcel) are never touched.

Usage: build_addr_links.py <snapshot-dir> <issuer> <out.jsonl>
"""
import csv, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "etrakit", "harvest"))
import etrakit_lib as L  # noqa: E402
NIGHTLY = os.path.join(HERE, "..", "..", "downloads", "dcad", "nightly", "nightly_appraisals.csv")
ELIGIBLE = {"apn_address_only", "apn_missing", "apn_property_type_not_parcel", "not_detail_candidate", "parcel_id_missing"}


def main():
    snap, issuer, out = sys.argv[1:4]
    addr, pzip = {}, {}
    with open(NIGHTLY, newline="", encoding="cp1252", errors="replace") as f:
        for r in csv.DictReader(f):
            if (r.get("cityTaxingUnitCode") or "").strip() != issuer:
                continue
            p = (r.get("pid") or "").strip()
            if not p.isdigit():
                continue
            pid = str(int(p))
            pzip[pid] = (r.get("situsZip") or "").strip()[:5]
            a = r.get("situs_street_address") or " ".join(
                x for x in (r.get(k, "").strip() for k in ("situsStreetNumb", "situsStreetPrefix", "situsStreetName", "situsStreetSuff")) if x)
            k = L.norm_address(a)
            if k:
                addr.setdefault(k, set()).add(pid)
    n = {"eligible": 0, "linked": 0, "no_address": 0, "not_in_roll": 0, "multiple_pids": 0, "zip_differs": 0}
    with open(out, "w") as w:
        for line in open(os.path.join(snap, "linked-permits.jsonl")):
            r = json.loads(line)
            if r.get("linkStatus") == "linked" or r.get("unlinkedReason") not in ELIGIBLE:
                continue
            n["eligible"] += 1
            a = r.get("siteAddress") or r.get("listSiteAddress")
            k = L.norm_address(a) if a else None
            if not k:
                n["no_address"] += 1; continue
            pids = addr.get(k)
            if not pids:
                n["not_in_roll"] += 1; continue
            if len(pids) > 1:
                n["multiple_pids"] += 1; continue
            pid = next(iter(pids))
            z = re.search(r"\b(\d{5})(?:-\d{4})?\s*$", r.get("siteCityStateZip") or "")
            if z and pzip.get(pid) and z.group(1) != pzip[pid]:
                n["zip_differs"] += 1; continue
            n["linked"] += 1
            w.write(json.dumps({"permitNumber": r.get("permitNumber"), "recordIds": r.get("recordIds"), "pID": pid,
                                "addressKey": k, "sourceAddress": a, "unlinkedReason": r.get("unlinkedReason"),
                                "rule": "ADDR-ONE-PID v1 (exact site address -> one DCAD %s pID in nightly roll)" % issuer}) + "\n")
    print(json.dumps({"snapshot": snap, "issuer": issuer, "rollAddressKeys": len(addr), **n}))


if __name__ == "__main__":
    main()
