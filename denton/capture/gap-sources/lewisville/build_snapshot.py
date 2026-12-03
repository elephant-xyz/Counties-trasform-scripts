#!/usr/bin/env python3
"""Build snapshots/lewisville-mgo-issued from raw/mgo-issued monthly CSVs (python3 -I).
Link order (never guessed):
  LEW-RNUM v1   RNUMBER 'R<digits>' -> DCAD pID <digits> when that pID is in the DCAD nightly roll 2026-11-30 (explicit id)
  LEW-LINK v1   exact PermitNumber == DCAD C12 permitNumber on exactly one pID (DCAD certified 2026 permits)
  ADDR-ONE-PID v1  exact normalized PermitAddress -> exactly one C12 pID in the nightly roll (no ZIP printed)
Multiple-pID address matches -> candidates; everything else -> unlinked with reason."""
import collections, csv, datetime, hashlib, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "relink"))
import roll_index as R  # noqa: E402
PP = R.PP
RAW = os.path.join(HERE, "raw", "mgo-issued")
OUT = os.path.join(PP, "snapshots", "lewisville-mgo-issued")
DCADP = os.path.join(PP, "..", "downloads", "dcad-certified-json", "dcad-permits-2026.jsonl")
PAGE = "https://eservices.cityoflewisville.com/BuildingPermitsIssued/"


def d(raw):
    raw = (raw or "").strip()
    if not raw:
        return {"evidence_state": "confirmed_empty", "raw": None, "value": None}
    try:
        v = datetime.datetime.strptime(raw, "%m/%d/%Y").date()
    except ValueError:
        return {"evidence_state": "invalid_quarantined", "raw": raw, "value": None}
    if v > datetime.date(2026, 12, 1):
        return {"evidence_state": "invalid_quarantined", "raw": raw, "value": None, "why": "future_date"}
    return {"evidence_state": "confirmed_present", "raw": raw, "value": v.isoformat()}


def main():
    idx, tg = R.load(), R.targets()
    dnum = collections.defaultdict(set)
    for line in open(DCADP):
        if '"issuer": "C12"' not in line:
            continue
        r = json.loads(line)
        if r.get("issuer") == "C12" and r.get("permitNumber"):
            dnum[re.sub(r"\s+", "", r["permitNumber"])].add(str(r["pID"]))
    old = set()
    for fn in ("linked-permits.jsonl", "unlinked-permits.jsonl", "candidates.jsonl"):
        p = os.path.join(PP, "snapshots", "lewisville", fn)
        if os.path.exists(p):
            for line in open(p):
                old.add(json.loads(line).get("permit_number_normalized"))
    man = {json.loads(l)["file"]: json.loads(l) for l in open(os.path.join(RAW, "manifest.jsonl"))}
    rows, seen = [], {}
    n = collections.Counter()
    for fn in sorted(man):
        m = man[fn]
        with open(os.path.join(RAW, fn), encoding="utf-8-sig", errors="replace", newline="") as f:
            for i, r in enumerate(csv.DictReader(f)):
                n["read"] += 1
                pn = re.sub(r"\s+", "", r.get("PermitNumber") or "")
                rowsha = hashlib.sha256(json.dumps(r, sort_keys=True).encode()).hexdigest()
                if pn in seen:
                    n["duplicate_permit_number"] += 1
                    seen[pn]["also_in_rows"].append({"file": fn, "row": i + 2, "row_sha256": rowsha})
                    continue
                addr = (r.get("PermitAddress") or "").strip()
                rec = {"jurisdictionKey": "lewisville", "countyFips": "48121", "dcadIssuerCode": "C12",
                       "source_system": "lewisville-query-v2:MGO_All_Issued_Permits", "source_page": PAGE,
                       "source_url": m["url"], "source_fetched_at": m["fetchedAt"], "source_file": "gap-sources/lewisville/raw/mgo-issued/" + fn,
                       "source_file_sha256": m["sha256"], "source_row_key": "%s!%d:PermitID=%s" % (fn, i + 2, r.get("PermitID")),
                       "source_row_sha256": rowsha, "source_row": r, "also_in_rows": [],
                       "permit_number_raw": r.get("PermitNumber"), "permit_number_normalized": pn,
                       "permit_type": r.get("PermitType"), "permit_class": r.get("PermitClass"), "description": r.get("DescriptionOfWork"),
                       "status": {"evidence_state": "confirmed_present" if r.get("CurrentStatus") else "confirmed_empty", "value": r.get("CurrentStatus") or None},
                       "issued_date": d(r.get("PermitIssuedDate")), "final_inspection_date": d(r.get("FinalInspectionDate")),
                       "final_inspection_type": r.get("FinalInspectionType") or None,
                       "valuation": {"evidence_state": "confirmed_present" if r.get("EstimatedImprovementValue") else "confirmed_empty", "raw": r.get("EstimatedImprovementValue") or None},
                       "address_raw": addr or None, "rnumber_raw": (r.get("RNUMBER") or "").strip() or None,
                       "contractor_name_raw": r.get("Contractor") or None, "contractor_attribution": "source_name_only" if r.get("Contractor") else None,
                       "contractor_evidence_state": "confirmed_present" if r.get("Contractor") else "confirmed_empty",
                       "contractor_license": None, "contractor_license_evidence_state": "unavailable",
                       "in_prior_lewisville_snapshot": pn in old}
                if rec["issued_date"]["evidence_state"] == "invalid_quarantined":
                    n["issued_date_quarantined"] += 1
                seen[pn] = rec
                # linking
                rn = rec["rnumber_raw"]; pid = None; why = None
                mrn = re.fullmatch(r"R0*(\d+)", rn or "")
                dn = dnum.get(pn, set())
                if mrn and mrn.group(1) in idx["unit"]:
                    pid = mrn.group(1); rule = "LEW-RNUM v1"
                    rec["link_evidence"] = {"rnumber": rn, "roll_unit": idx["unit"][pid],
                                            "address_agrees": R.norm(addr) in {k for k, ps in idx["addr"].get(idx["unit"][pid], {}).items() if pid in ps}}
                    if dn and pid not in dn:
                        rec["parcel_evidence_state"] = "conflicting"; rec["dcad_number_pids"] = sorted(dn); n["rnum_vs_dcad_number_conflict"] += 1
                elif len(dn) == 1:
                    pid = next(iter(dn)); rule = "LEW-LINK v1"; rec["link_evidence"] = {"dcad_c12_permit_number": pn}
                else:
                    st, p2, c, k = R.resolve(idx, "C12", addr)
                    rec["addr_one_pid"] = {"state": st, "addressKey": k, "candidatePids": c}
                    if st == "linked":
                        pid = p2; rule = R.RULE
                    else:
                        why = ("rnumber_not_in_roll" if rn and mrn else "rnumber_format_unrecognized" if rn else "no_rnumber") + "+address_" + st
                        if len(dn) > 1:
                            why = "dcad_number_on_multiple_pids"
                if pid:
                    rec.update(parcel_identifier=pid, link_rule_version=rule, link_state="linked")
                    n["linked:" + rule] += 1
                else:
                    rec.update(parcel_identifier=None, link_state="candidate" if why and "multiple_pids" in why else "unlinked", unlinked_reason=why)
                    if why and "multiple_pids" in why:
                        rec["candidate_pids"] = rec["addr_one_pid"]["candidatePids"]
                    n[rec["link_state"]] += 1
                rows.append(rec)
    os.makedirs(OUT, exist_ok=True)
    tp = collections.Counter(); tgt = set(); years = collections.Counter()
    h = hashlib.sha256()
    files = {"linked": "linked-permits.jsonl", "candidate": "candidates.jsonl", "unlinked": "unlinked-permits.jsonl"}
    fh = {k: open(os.path.join(OUT, v), "w") for k, v in files.items()}
    for rec in rows:
        s = json.dumps(rec, sort_keys=True) + "\n"; h.update(s.encode()); fh[rec["link_state"]].write(s)
        years[(rec["issued_date"].get("value") or "none")[:4]] += 1
        p = rec.get("parcel_identifier")
        if p and p in tg:
            tgt.add(p); tp[tg[p]["city"]] += 1
    for x in fh.values():
        x.close()
    summ = {"jurisdictionKey": "lewisville-mgo-issued", "countyKey": "tx-denton", "fips": "48121", "kit": "soofi-xyz team kit v0.203.0",
            "dcadIssuerCode": "C12", "sourceSystem": "lewisville-query-v2:MGO_All_Issued_Permits", "sourcePage": PAGE,
            "sourceDiscovery": "city building-permit-reports page (Wayback 2023-05-17) links BuildingPermitsIssued/, which calls webservice Building/PermitsIssued_ReportLinks -> monthly MGO_All_Issued_Permits CSV links; same public endpoint queried month by month 2019-01..2026-11 (anonymous, 1 request at a time, >=1.5 s)",
            "completedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "snapshotSha256": h.hexdigest(),
            "coverage": {"issued_first": min(r["issued_date"]["value"] for r in rows if r["issued_date"].get("value")),
                         "issued_last": max(r["issued_date"]["value"] for r in rows if r["issued_date"].get("value")),
                         "note": "endpoint returns nothing before 2019-07 (MGO Connect go-live ~2019-10); 2019-07..09 sparse"},
            "issuedByYear": dict(sorted(years.items())), "counts": dict(n), "uniquePermits": len(rows),
            "alsoInPriorLewisvilleSnapshot": sum(1 for r in rows if r["in_prior_lewisville_snapshot"]),
            "linkRules": __doc__, "targets": {"pidsGained": len(tgt), "permitsOnTargetPids": dict(tp)},
            "rawManifest": "gap-sources/lewisville/raw/mgo-issued/manifest.jsonl",
            "capability": {"issued": "present", "final_inspection_date": "present(partial)", "status": "present (as of fetch)", "address": "present",
                           "valuation": "present(partial)", "contractor name": "present (source name only; no licence)", "parcel id": "RNUMBER on ~30% (DCAD pID)",
                           "application/expiration": "unavailable"}}
    json.dump(summ, open(os.path.join(OUT, "summary.json"), "w"), indent=1)
    print(json.dumps({k: summ[k] for k in ("coverage", "counts", "uniquePermits", "alsoInPriorLewisvilleSnapshot", "targets", "issuedByYear")}))


if __name__ == "__main__":
    main()
