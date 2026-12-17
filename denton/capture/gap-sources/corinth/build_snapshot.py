"""Corinth (DCAD C04) legacy eTRAKiT -> kit bulk snapshot snapshots/corinth-etrakit-legacy/.

Raw input: raw/lists/prefix_*.csv written by probes/probe_all.py (anonymous BEGINS WITH A-Z/0-9 searches
+ CSV export on https://trakit.cityofcorinth.com/etrakit/Search/permit.aspx), listed with sha256 in
raw/manifest.jsonl. The anonymous view holds only ~688 legacy records (mostly applications never issued);
the export has number, application date, issued date, site address, record id - no parcel id.
So nothing links: exact-address matches go to candidates.jsonl, the rest to unlinked-permits.jsonl.

usage: python3 -I build_snapshot.py
"""
import csv
import io
import json
import os
import re
import sys
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import gap_lib as G  # noqa: E402

URL = "https://trakit.cityofcorinth.com/etrakit/Search/permit.aspx"
JUR = "corinth-etrakit-legacy"
CITY = "C04"


def main():
    observed = date(2026, 11, 29)
    man = [json.loads(l) for l in open(os.path.join(HERE, "raw", "manifest.jsonl"))]
    latest = {}
    for m in man:
        latest[m["search"]["value"]] = m
    roll = G.Roll()
    dcad = G.dcad_permit_numbers(CITY)
    recs = {}
    read = 0
    for prefix, m in sorted(latest.items()):
        p = os.path.join(HERE, m["file"])
        if G.sha256_file(p) != m["sha256"]:
            raise SystemExit("sha256 mismatch " + p)
        txt = open(p, "rb").read().decode("utf-8-sig")
        for i, r in enumerate(csv.DictReader(io.StringIO(txt)), start=2):
            read += 1
            pn = (r.get("Permit Number") or "").strip()
            if not pn:
                continue
            k = re.sub(r"\s+", "", pn.upper())
            e = recs.setdefault(k, {"row": r, "refs": [], "pn": pn, "m": m})
            e["refs"].append({"file": m["file"], "row": i, "sha256": m["sha256"]})
    linked, cands, unl = [], [], []
    reasons = {}
    ev = {"application_date": {}, "issued_date": {}}
    cov = {"application_date": [], "issued_date": []}
    in_dcad = 0
    for k, e in recs.items():
        r = e["row"]
        addr = (r.get("Site Address") or "").strip()
        app = G.date_field(r.get("Application"), "Application", observed)
        iss = G.date_field(r.get("Issued"), "Issued", observed)
        if iss["evidence_state"] == "unknown":
            iss["note"] = "blank in the anonymous list export (not proof the permit was never issued)"
        for f, v in (("application_date", app), ("issued_date", iss)):
            ev[f][v["evidence_state"]] = ev[f].get(v["evidence_state"], 0) + 1
            if v["value"]:
                cov[f].append(v["value"])
        dm = dcad.get(k)
        if dm:
            in_dcad += 1
        out = {
            "jurisdictionKey": JUR, "source_system": "corinth-etrakit", "source_url": URL,
            "source_dataset_id": "corinth-etrakit-permit-search-anonymous",
            "source_fetched_at": e["m"]["fetchedAt"], "source_file": os.path.join(HERE, e["refs"][0]["file"]),
            "source_file_sha256": e["refs"][0]["sha256"], "source_rows": e["refs"],
            "source_record_key": (r.get("RECORDID") or "").strip() or None,
            "source_row_key": "%s!%d" % (e["refs"][0]["file"], e["refs"][0]["row"]),
            "permit_number_raw": e["pn"], "permit_number_normalized": k,
            "permit_number_normalization": "remove whitespace, upper",
            "application_date": app, "issued_date": iss,
            "final_date": G.unavailable("anonymous list has no final date; detail tabs are empty anonymously"),
            "expiration_date": G.unavailable("anonymous list has no expiration date"),
            "status": None, "status_evidence_state": "unavailable",
            "permit_type": None, "description": None,
            "address_raw": addr or None,
            "contractor_name_raw": None, "contractor_evidence_state": "unavailable",
            "contractor_license": None, "contractor_license_evidence_state": "unavailable",
            "valuation": None, "valuation_evidence_state": "unavailable",
            "in_dcad_c04": bool(dm), "dcad_c04_matches": dm or [],
            "parcel_identifier": None, "link_rule_version": G.ADDR_RULE,
        }
        key, allp, cityp = roll.address_candidates(addr, CITY)
        out["address_key"] = key
        if not addr:
            reason = "address_missing"
        elif key is None:
            reason = "address_not_single_house_number"
        elif not allp:
            reason = "no_dcad_situs_match"
        elif len(cityp) == 1:
            reason = "address_only_candidate"
        elif len(cityp) > 1:
            reason = "ambiguous_dcad_situs_match"
        else:
            reason = "dcad_situs_match_outside_c04"
        out["candidate_pids"] = allp
        out["candidate_pids_in_city"] = cityp
        out["unlinked_reason"] = reason
        reasons[reason] = reasons.get(reason, 0) + 1
        (cands if reason == "address_only_candidate" else unl).append(out)
    summary = {
        "routeKey": "corinth-etrakit-legacy-anonymous-list", "adapterKey": "centralsquare-etrakit-list",
        "dcadIssuerCode": CITY, "sourceSystem": "corinth-etrakit", "sourceUrl": URL,
        "dedupe": "exact permit number, whitespace removed, upper",
        "linkRule": "no parcel id in source -> no links; " + G.ADDR_RULE,
        "dcadRoll": {"file": G.DCAD_ROLL, "sha256": roll.sha256},
        "counts": {"read": read, "distinct_permit_numbers": len(recs), "linked": len(linked),
                   "candidates": len(cands), "unlinked": len(unl), "unlinked_by_reason": reasons,
                   "in_dcad_c04_by_exact_number": in_dcad},
        "coverage": {f: ({"first": min(v), "last": max(v)} if v else None) for f, v in cov.items()},
        "fieldEvidenceStateCounts": ev,
        "capability": {"permit_number": "confirmed_present", "application_date": "confirmed_present",
                       "issued_date": "confirmed_present (39 rows) / unknown when blank",
                       "status": "unavailable", "type": "unavailable", "description": "unavailable",
                       "final_date": "unavailable", "expiration_date": "unavailable",
                       "address": "confirmed_present (sparse)", "valuation": "unavailable",
                       "contractor_name": "unavailable", "contractor_license": "unavailable",
                       "parcel_identifier": "unavailable"},
        "knownGaps": ["anonymous eTRAKiT exposes only ~688 legacy records (2015-2025), mostly never-issued "
                      "applications; the issued history 1994-2025-03 is not public anonymously",
                      "detail pages render empty tabs anonymously (no type/status/parcel)"],
    }
    d, s = G.write_snapshot(JUR, linked, cands, unl, summary)
    print(json.dumps(s["counts"]), s["coverage"])


if __name__ == "__main__":
    main()
