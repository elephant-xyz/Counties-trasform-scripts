#!/usr/bin/env python3
"""Build snapshots/plano-bi-permits from Plano's public ArcGIS layer(s) (python3 -I).
Source: https://maps.planogis.org/arcgiswad/rest/services/BuildingInspection/BI_Permits/MapServer/{0,1} (anonymous).
Only Denton-County (DCAD C29) evidence is linked: SITE_APN is Plano's own parcel id (P#####), not DCAD, so linking is
ADDR-ONE-PID v1: exact normalized SITE_ADDR -> exactly one pID with cityTaxingUnitCode C29 in the DCAD nightly roll 2026-11-30
(no ZIP printed). Rows whose address matches several C29 pIDs -> candidates. Rows with no C29 match are Collin-County
(out of scope) or unresolved and are counted, not written, except those whose address is a C29 situs with a unit
(written unlinked)."""
import collections, datetime, glob, hashlib, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "relink"))
import roll_index as R  # noqa: E402
PP = R.PP
OUT = os.path.join(PP, "snapshots", "plano-bi-permits")
LAYERS = {"bi-permits-residential": "BI_Permits/MapServer/0", "bi-permits-commercial": "BI_Permits/MapServer/1"}


def ms(v):
    if v is None:
        return {"evidence_state": "confirmed_empty", "raw": None, "value": None}
    dt = datetime.datetime.fromtimestamp(v / 1000, datetime.timezone.utc).date()
    if dt > datetime.date(2026, 12, 1) or dt.year < 1950:
        return {"evidence_state": "invalid_quarantined", "raw": v, "value": None}
    return {"evidence_state": "confirmed_present", "raw": v, "value": dt.isoformat()}


def main():
    if "--residential-only" in sys.argv:
        LAYERS.pop("bi-permits-commercial", None)
    idx, tg = R.load(), R.targets()
    n = collections.Counter(); rows = {}; yrs = collections.Counter()
    for sub, lay in LAYERS.items():
        d = os.path.join(HERE, "raw", sub)
        if not os.path.exists(os.path.join(d, "manifest.jsonl")):
            continue
        for line in open(os.path.join(d, "manifest.jsonl")):
            m = json.loads(line)
            for f in json.load(open(os.path.join(d, m["file"])))["features"]:
                a = f["attributes"]; n["read:" + sub] += 1
                pn = (a.get("PERMIT_NO") or "").strip()
                key = pn or "%s:%s" % (sub, a["OBJECTID"])
                if key in rows:
                    n["duplicate_permit_number"] += 1; rows[key]["also_in"].append({"layer": lay, "objectid": a["OBJECTID"], "page": m["file"]}); continue
                st, pid, c, k = R.resolve(idx, "C29", a.get("SITE_ADDR"))
                if st == "not_in_roll" or st == "no_address":
                    n["no_c29_match(" + st + ")"] += 1
                    continue
                rec = {"jurisdictionKey": "plano", "countyFips": "48121", "dcadIssuerCode": "C29", "source_system": "plano-arcgis:" + lay,
                       "source_url": m["url"], "source_fetched_at": m["fetchedAt"], "source_page_sha256": m["sha256"],
                       "source_file": "gap-sources/plano/raw/%s/%s" % (sub, m["file"]), "source_row_key": "%s:OBJECTID=%s" % (lay, a["OBJECTID"]),
                       "source_row_sha256": hashlib.sha256(json.dumps(a, sort_keys=True).encode()).hexdigest(), "source_row": a, "also_in": [],
                       "permit_number_raw": a.get("PERMIT_NO"), "permit_number_normalized": pn, "permit_type": a.get("PermitType"),
                       "permit_subtype": a.get("PermitSubType"), "description": a.get("Description"), "status": a.get("STATUS"),
                       "application_date": ms(a.get("APPLIED")), "approved_date": ms(a.get("APPROVED")), "issued_date": ms(a.get("ISSUED")),
                       "final_date": ms(a.get("FINALED")), "expiration_date": ms(a.get("EXPIRED")),
                       "address_raw": a.get("SITE_ADDR"), "unit_raw": a.get("SITE_UNIT_NO"), "plano_parcel_raw": a.get("SITE_APN"),
                       "contractor_evidence_state": "unavailable", "contractor_license_evidence_state": "unavailable",
                       "valuation": {"evidence_state": "unavailable"},
                       "addr_one_pid": {"rule": R.RULE, "state": st, "addressKey": k, "candidatePids": c}}
                if st == "linked":
                    rec.update(parcel_identifier=pid, link_rule_version=R.RULE, link_state="linked")
                else:
                    rec.update(parcel_identifier=None, link_state="candidate", unlinked_reason="address_" + st, candidate_pids=c)
                n[rec["link_state"]] += 1
                yrs[(rec["issued_date"]["value"] or "none")[:4]] += 1
                rows[key] = rec
    os.makedirs(OUT, exist_ok=True)
    h = hashlib.sha256(); tp = collections.Counter(); tgt = set()
    fh = {"linked": open(os.path.join(OUT, "linked-permits.jsonl"), "w"), "candidate": open(os.path.join(OUT, "candidates.jsonl"), "w")}
    open(os.path.join(OUT, "unlinked-permits.jsonl"), "w").close()
    for rec in rows.values():
        s = json.dumps(rec, sort_keys=True) + "\n"; h.update(s.encode()); fh[rec["link_state"]].write(s)
        p = rec.get("parcel_identifier")
        if p in tg:
            tgt.add(p); tp[tg[p]["city"]] += 1
    for x in fh.values():
        x.close()
    vals = [r["issued_date"]["value"] for r in rows.values() if r["issued_date"]["value"]]
    summ = {"jurisdictionKey": "plano-bi-permits", "countyKey": "tx-denton", "fips": "48121", "kit": "soofi-xyz team kit v0.203.0",
            "dcadIssuerCode": "C29", "layers": LAYERS, "completedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "snapshotSha256": h.hexdigest(), "counts": dict(n), "writtenRows": len(rows),
            "coverage": {"issued_first": min(vals) if vals else None, "issued_last": max(vals) if vals else None,
                         "note": "layer volume is regular from 2016 (TRAKiT era); 2000-2015 rows are sparse carry-overs"},
            "issuedByYearDentonRows": dict(sorted(yrs.items())), "linkRule": __doc__,
            "unlinkedNote": "Rows whose address is not a C29 (Denton) situs are not written (Collin County Plano is out of scope).",
            "targets": {"pidsGained": len(tgt), "permitsOnTargetPids": dict(tp)}}
    json.dump(summ, open(os.path.join(OUT, "summary.json"), "w"), indent=1)
    print(json.dumps({k: summ[k] for k in ("counts", "writtenRows", "coverage", "targets", "issuedByYearDentonRows")}))


if __name__ == "__main__":
    main()
