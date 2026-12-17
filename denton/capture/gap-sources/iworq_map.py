"""Shared builder for iWorQ public *map* exports (Denton gap pass, 2026-11-30). Stdlib only; python3 -I.

Source: the iWorQ citizen portal's anonymous permit map (https://<host>/<DSN>/map/600). Its "Advanced Search"
lookup filter (GET /<aid>/map/advanced[Arcgis]Filter/<field>/<value>/<layer>/<fid>) answers anonymously with
the matching permits: recordnum, propertyparcel, propertyaddress (+ status_id on some portals). The portal's
permit *search* page is behind reCAPTCHA and was not used. The host later answered with an AWS WAF challenge
(x-amzn-waf-action: challenge); harvesting stopped there and nothing was retried or worked around, so only the
filter responses already saved are used.

Link (IWQ-MAP v1):
  - propertyparcel "R<digits>" or "<digits>" whose pID is in nightly-20261130 -> linked (exact source parcel id),
    unless the address resolves (ADDR-ONE-PID v1) to a different single pID -> unlinked parcel_address_conflict;
  - parcel id not in the roll -> unlinked (never re-linked by address);
  - other parcel formats (DCAD geo/abstract codes such as SG0256A) -> address candidate only;
  - no parcel id -> ADDR-ONE-PID v1 (exact address -> one pID in the city's roll; printed ZIP must agree).
No dates are printed by the map; issued/application dates are recorded as unavailable, never derived from the
permit number.
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gap_lib as G  # noqa: E402

ZIP_TAIL = re.compile(r",?\s*TX\.?\s*(\d{5})(?:-\d{4})?\s*$", re.I)
PID_RE = re.compile(r"R?(\d{3,8})")


def split_address(raw, city_words):
    a = " ".join((raw or "").split())
    z = ZIP_TAIL.search(a)
    zip5 = z.group(1) if z else None
    if z:
        a = a[:z.start()].rstrip(" ,")
    for w in city_words:
        a = re.sub(r",?\s+%s$" % re.escape(w), "", a, flags=re.I)
    return a.strip(" ,") or None, zip5


def build(jur, city_code, city_words, raw_dir, responses, source_page, capability_note):
    """responses: list of (file_name, filter_label). Returns summary."""
    man = {}
    for line in open(os.path.join(raw_dir, "manifest.jsonl")):
        m = json.loads(line)
        man[m["file"]] = m
    roll = G.CityRoll({city_code})
    dcad = G.dcad_permit_numbers(city_code)
    targets = G.target_pids(city_code)
    recs, read, checks = {}, 0, {}
    statusname = {}
    for fname, label in responses:
        m = man[fname]
        p = os.path.join(raw_dir, fname)
        if G.sha256_file(p) != m["sha256"]:
            raise SystemExit("sha256 mismatch " + p)
        j = json.load(open(p))
        for s in j.get("statusmap") or []:
            statusname[str(s["status_id"])] = (s.get("statusname") or "").strip()
        checks[fname] = {"filter": label, "permits": len(j["permits"]), "sha256": m["sha256"]}
        for i, x in enumerate(j["permits"]):
            read += 1
            k = (x.get("recordnum") or "").strip().upper()
            if k in recs:
                recs[k]["dupes"].append("%s#%d" % (fname, i))
                continue
            recs[k] = {"x": x, "m": m, "i": i, "label": label, "dupes": []}
    linked, cands, unl, reasons = [], [], [], {}
    for k, e in recs.items():
        x, m = e["x"], e["m"]
        addr, zip5 = split_address(x.get("propertyaddress"), city_words)
        parcel = (x.get("propertyparcel") or "").strip()
        st = str(x.get("status_id") or "")
        dm = dcad.get(re.sub(r"\s+", "", k))
        out = {
            "jurisdictionKey": jur, "source_system": "iworq-portal-map-filter", "source_url": m["url"],
            "source_page": source_page, "source_dataset_id": "%s-%s" % (jur, m["file"].rsplit(".", 1)[0]),
            "source_fetched_at": m["fetchedAt"], "source_file": os.path.join(raw_dir, m["file"]),
            "source_file_sha256": m["sha256"], "source_filter": e["label"],
            "source_row_key": "%s!permits[%d]" % (m["file"], e["i"]),
            "source_row_raw": {kk: x.get(kk) for kk in ("recordnum", "recordiid", "propertyparcel",
                                                        "propertyaddress", "status_id", "zoningname")},
            "permit_number_raw": x.get("recordnum"), "permit_number_normalized": k,
            "permit_number_normalization": "strip; upper", "source_record_iid": x.get("recordiid"),
            "issued_date": G.unavailable("map filter prints no dates; not derived from the permit number"),
            "application_date": G.unavailable("map filter prints no dates"),
            "final_date": G.unavailable("map filter prints no dates"),
            "expiration_date": G.unavailable("map filter prints no dates"),
            "status": statusname.get(st) or None, "status_evidence_state": "stale" if st else "unavailable",
            "permit_type": None, "permit_subtype": e["label"], "description": None,
            "address_raw": x.get("propertyaddress"), "address_street": addr, "address_zip": zip5,
            "valuation": None, "valuation_evidence_state": "unavailable",
            "contractor_name_raw": None, "contractor_evidence_state": "unavailable",
            "contractor_license": None, "contractor_license_evidence_state": "unavailable",
            "site_parcel_raw": parcel or None, "in_dcad_issuer_by_number": bool(dm), "dcad_matches": dm or [],
            "duplicate_rows": e["dupes"], "parcel_identifier": None, "link_rule_version": "IWQ-MAP v1",
        }
        al = roll.link(addr, city_code, zip5)
        out["address_key"], out["address_link_status"], out["candidate_pids_in_city"] = al["key"], al["status"], al["pids"]
        pm = PID_RE.fullmatch(parcel)
        reason = None
        if pm:
            pid = str(int(pm.group(1)))
            if pid not in roll.all_pids:
                reason = "parcel_pid_not_in_dcad_roll"
            elif al["status"] == "linked" and al["pid"] != pid:
                reason = "parcel_address_conflict"
            else:
                out.update(parcel_identifier=pid, parcel_identifier_kind="dcad_pid", link_rule="exact_source_parcel_id",
                           parcel_city_code=roll.pcode.get(pid, "outside_issuer"))
        elif parcel:
            reason = "address_only_candidate" if al["status"] == "linked" else "parcel_non_pid_format_" + al["status"]
            out["parcel_format_note"] = "source parcel is not a DCAD pID (geo/abstract code); never linked"
        elif al["status"] == "linked":
            out.update(parcel_identifier=al["pid"], parcel_identifier_kind="dcad_pid", link_rule=G.ADDR_ONE_PID)
        else:
            reason = {"no_address": "address_missing", "not_in_roll": "no_dcad_situs_match",
                      "multiple_pids": "ambiguous_dcad_situs_match", "zip_differs": "zip_differs"}[al["status"]]
        if out["parcel_identifier"]:
            out["is_gap_target"] = out["parcel_identifier"] in targets
            linked.append(out)
        else:
            out["unlinked_reason"] = reason
            reasons[reason] = reasons.get(reason, 0) + 1
            (cands if reason == "address_only_candidate" else unl).append(out)
    gained = sorted({r["parcel_identifier"] for r in linked} & targets, key=int)
    summary = {
        "routeKey": jur, "adapterKey": "iworq-map-filter-bulk-snapshot", "dcadIssuerCode": city_code,
        "sourceSystem": "iworq-portal-map-filter", "sourcePages": [source_page], "responseChecks": checks,
        "dedupe": "exact permit number (recordnum)", "linkRule": "IWQ-MAP v1 + " + G.ADDR_ONE_PID,
        "dcadRoll": {"file": G.NIGHTLY_1130, "sha256": roll.sha256},
        "counts": {"read": read, "distinct_permit_numbers": len(recs), "linked": len(linked),
                   "linked_by_parcel_id": sum(1 for r in linked if r["link_rule"] == "exact_source_parcel_id"),
                   "linked_by_address": sum(1 for r in linked if r["link_rule"] != "exact_source_parcel_id"),
                   "candidates": len(cands), "unlinked": len(unl), "unlinked_by_reason": reasons,
                   "in_dcad_issuer_by_exact_number": sum(1 for r in linked + cands + unl if r["in_dcad_issuer_by_number"]),
                   "gap_targets_in_city": len(targets), "gap_targets_gained": len(gained)},
        "gapTargetsGained": gained,
        "coverage": {"permit_number_years": sorted({k[:4] for k in recs if k[:2] == "20"})},
        "capability": {"permit_number": "confirmed_present", "parcel_identifier": "DCAD prop_id (map parcel layer)",
                       "address": "present", "status": "stale (map time) where printed", "permit_subtype": "filter value",
                       "issued_date": "unavailable", "application_date": "unavailable", "final_date": "unavailable",
                       "expiration_date": "unavailable", "description": "unavailable", "valuation": "unavailable",
                       "contractor_name": "unavailable", "contractor_license": "unavailable"},
        "knownGaps": [capability_note],
    }
    d, s = G.write_snapshot(jur, linked, cands, unl, summary)
    return d, s
