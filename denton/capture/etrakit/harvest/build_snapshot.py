"""Write the kit bulk snapshot for one eTRAKiT jurisdiction.

usage: python3 -I build_snapshot.py <frisco|flower-mound>

Output (kit county-permit-adapter bulk layout):
  snapshot/<city>/linked-permits.jsonl  one normalized permit per line, every list record included;
                                        parcel_identifier is set ONLY from an exact source parcel id
                                        (Frisco D<pID>, Flower Mound R<pID>), else null + unlinkedReason
  snapshot/<city>/summary.json          {jurisdictionKey, routeKey, adapterKey, snapshotSha256, completedAt, counts...}
Safe to run while a harvest is in progress (it reports complete=false and completedAt=null then).
"""
import hashlib
import json
import os
import sys
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import etrakit_lib as L  # noqa: E402

DATE_KEYS = {"Applied Date": "applied", "Approved Date": "approved", "Issued Date": "issued",
             "Finaled Date": "finaled", "Expiration Date": "expiration"}


def list_dates(e, observed_on):
    """Flower Mound list columns; a blank list cell is `unknown`, never `confirmed_empty`."""
    out = {}
    row = e["listRow"]
    for col, lab in (("Application", "Applied Date"), ("Issued", "Issued Date")):
        if col in row:
            out[DATE_KEYS[lab]] = L.check_date(row.get(col), lab, e["permitNumber"], observed_on, False, "list_csv")
    return out


def build(city):
    portal = L.PORTALS[city]
    P = L.Paths(city)
    idx = L.load_index(P)
    if not idx:
        idx, _ = L.build_list_index(P)
    lsum = L.read_json(P.list_summary, {})
    cand = L.read_json(P.candidates)
    cand_keys = set(cand["keys"]) if cand else None
    complete = L.read_json(P.complete)
    observed_on = L.now_pt().date()
    os.makedirs(P.snapshot, exist_ok=True)
    out_path = os.path.join(P.snapshot, "linked-permits.jsonl")
    tmp = out_path + ".tmp"
    c_link, c_reason, c_detail, c_dates, c_contr = Counter(), Counter(), Counter(), Counter(), Counter()
    h = hashlib.sha256()
    with open(tmp, "w") as f:
        for k in sorted(idx):
            e = idx[k]
            st = L.read_json(P.rec(k)) or {}
            ex = L.read_json(P.ext(k)) if st.get("state") == "done" else None
            row = e["listRow"]
            contractors = []
            if row.get("CONTRACTOR NAME"):
                contractors.append({"role": "CONTRACTOR NAME (list column)", "nameRaw": row["CONTRACTOR NAME"].strip(),
                                    "license": None, "licenseState": "unavailable", "source": "list_csv"})
            rec = {
                "jurisdictionKey": portal["jurisdictionKey"], "countyFips": L.COUNTY_FIPS,
                "dcadIssuer": portal["issuer"], "adapterKey": L.ADAPTER_KEY,
                "permitNumber": e["permitNumber"], "permitNumberNormalized": k,
                "normalizationVersion": L.NORMALIZATION_VERSION, "recordIds": e["recordIds"],
                "permitNumberCollision": e.get("collision", False),
                "parentProjectNumber": (row.get("PARENT PROJECT NO") or None),
                "listSiteAddress": L.row_address(row),
                "listDates": list_dates(e, observed_on),
                "evidence": {"listWindows": e["windows"], "listCsv": e["csvRefs"]},
            }
            if ex:
                c_detail["fetched"] += 1
                rec.update({
                    "detailState": "fetched", "type": ex["type"], "subtype": ex["subtype"],
                    "shortDescription": ex["shortDescription"], "status": ex["status"], "notes": ex.get("notes"),
                    "dates": {DATE_KEYS[lab]: v for lab, v in ex["dates"].items()},
                    "siteAddress": ex["siteAddress"], "siteCityStateZip": ex["siteCityStateZip"],
                    "propertyType": ex["propertyType"], "sourceParcelIdRaw": ex["sourceParcelIdRaw"],
                    "subdivision": ex["subdivision"], "tract": ex["tract"], "block": ex["block"], "lot": ex["lot"],
                    "lotSizeSf": ex["lotSizeSf"], "inspectionRows": ex["inspectionRows"],
                })
                contractors += ex["contacts"]
                rec["evidence"]["detail"] = {"url": st["url"], "observedAt": st["observedAt"],
                                             "responseSha256": st["responseSha256"],
                                             "storedSha256": st["storedSha256"], "storedPath": st["storedPath"]}
                pid = ex["link"]["parcel_identifier"]
                rec["parcel_identifier"] = pid
                if pid:
                    rec.update(linkStatus="linked", linkBasis="exact_source_parcel_id")
                else:
                    rec.update(linkStatus="unlinked", unlinkedReason=ex["link"]["reason"])
                    if ex["link"].get("quarantinedParcelIdRaw"):
                        rec["sourceParcelIdState"] = "invalid_quarantined"
            else:
                state = st.get("state")
                if state in ("failed", "not_found"):
                    reason = "detail_" + state
                elif cand_keys is not None and k not in cand_keys:
                    reason = "not_detail_candidate"
                elif os.path.exists(os.path.join(P.dir, "DETAIL_DECISION_NEEDED.txt")):
                    reason = "detail_not_started_awaiting_user"
                else:
                    reason = "detail_pending"
                c_detail[reason] += 1
                rec.update(detailState=reason.replace("detail_", "") if reason.startswith("detail_") else "not_selected",
                           dates={}, parcel_identifier=None, linkStatus="unlinked", unlinkedReason=reason)
            rec["contractors"] = contractors
            c_contr["records_with_contractor"] += 1 if contractors else 0
            c_link[rec["linkStatus"]] += 1
            if rec["linkStatus"] == "unlinked":
                c_reason[rec["unlinkedReason"]] += 1
            for name, d in list(rec["dates"].items()) + [("list_" + n, d) for n, d in rec["listDates"].items()]:
                c_dates["%s:%s" % (name, d["state"])] += 1
            line = json.dumps(rec, sort_keys=True, separators=(",", ":")) + "\n"
            h.update(line.encode())
            f.write(line)
    os.replace(tmp, out_path)
    summary = {
        "jurisdictionKey": portal["jurisdictionKey"], "routeKey": portal["jurisdictionKey"],
        "adapterKey": L.ADAPTER_KEY, "jurisdictionName": portal["name"], "countyFips": L.COUNTY_FIPS,
        "dcadIssuer": portal["issuer"], "sourceUrl": portal["url"],
        "snapshotSha256": h.hexdigest(), "snapshotFile": "linked-permits.jsonl",
        "completedAt": complete["completedAt"] if complete else None, "complete": bool(complete),
        "builtAt": L.iso_pt(),
        "counts": {"records": len(idx), "linkStatus": dict(c_link), "unlinkedByReason": dict(sorted(c_reason.items())),
                   "detail": dict(c_detail), "dateEvidenceStates": dict(sorted(c_dates.items())),
                   "recordsWithContractorAttribution": c_contr["records_with_contractor"]},
        "coverage": {"windowsByState": lsum.get("windowsByState"), "cappedWindows": lsum.get("cappedWindows"),
                     "failedWindows": lsum.get("failedWindows"), "permitNumberCollisions": lsum.get("collisions")},
        "detailCandidates": ({k: cand[k] for k in ("candidates", "byReason", "dcadSitusAddresses")} if cand else None),
        "linkRule": ("exact Parcel ID R<pID>, leading zeros removed" if city == "flower-mound"
                     else "exact APN D<pID> with property type PARCEL or blank; ADD<n> stays unlinked"),
        "notes": ["contractor names are source attribution only; no licence is inferred",
                  "owner/applicant personal data is not retained",
                  "invalid or placeholder dates are invalid_quarantined with the raw value kept"],
    }
    L.write_json(os.path.join(P.snapshot, "summary.json"), summary)
    return summary


if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in L.PORTALS:
        sys.exit(__doc__)
    print(json.dumps(build(sys.argv[1]), indent=1))
