"""Build snapshots/shady-shores-council-permit-reports from the Town Council packet "Permit Report" pages
(text-cache/*.json written by harvest_packets.py). Stdlib + gap_lib; python3 -I.
Rows: Permit # | Property | Permit Type | Applied Date. Dedupe by exact permit number (first packet wins, later
copies recorded). Link: ADDR-ONE-PID v1 only (no parcel id is printed); suffix-less street -> candidate only.
Applied date is the source's 'Applied Date' (application_date); issued/final dates unavailable."""
import collections, json, os, re, sys
from datetime import date
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(os.path.dirname(HERE)))
import gap_lib as G  # noqa: E402
JUR, CODE = "shady-shores-council-permit-reports", "C34"
PN = re.compile(r"^\s*(\d{2}-\d{5}-\d{2})\b\s*(.*)$")
DT = re.compile(r"(\d{1,2}/\d{1,2}/\d{4})\s*$")
CITY = re.compile(r"[,\s]+(SHADY SHORES|LAKE DALLAS|DENTON)(\s*,?\s*(TX|TEXAS))?(\s+\d{5}(-\d{4})?)?\s*$", re.I)
STREET_END = re.compile(r"\b(DR|DRIVE|LN|LANE|ST|STREET|RD|ROAD|CIR|CIRCLE|CT|COURT|TRL|TRAIL|WAY|PL|PLACE|BLVD|AVE|AVENUE|"
                        r"PKWY|TER|TERRACE|LOOP|PATH|COVE|CV|AIRPARK|PT|POINT|RUN|BND|BEND|XING|HTS|HOLW|HOLLOW|PARK)\b\.?", re.I)


def records():
    out = []
    for fn in sorted(os.listdir(os.path.join(HERE, "text-cache")), key=lambda x: int(x.split(".")[0])):
        d = json.load(open(os.path.join(HERE, "text-cache", fn)))
        for p in d["reportPages"]:
            cur = None
            for line in p["text"].splitlines():
                m = PN.match(line)
                if m:
                    if cur: out.append(cur)
                    cur = {"num": m.group(1), "text": m.group(2).strip(), "pkt": d, "page": p["page"]}
                elif cur and line.strip() and not re.search(r"PermitReport|Page \d+ of \d+|^\s*\d{1,2}/\d{1,2}/\d{4} \d", line):
                    cur["text"] += " " + line.strip()
            if cur: out.append(cur)
    return out


TYPES = ["Septic Repair (additional lateral lines) Permit", "Patio/Gazebo w/slab/electric Permit", "Remodel and Addition Permit",
         "Septic Reinspection Permit", "Accessory Structure Permit", "Preliminary Plat Permit", "Gas Leak Repair Permit",
         "New Residence Permit", "Swimming Pool Permit", "Water Heater Permit", "Portable Storage Unit", "Patio Cover Permit",
         "Electrical Permit", "Sprinkler Permit", "Plumbing Permit", "Flatwork Permit", "Culvert Permit", "Decking Permit",
         "Mechanical Permit", "Patio/Gazebo Permit", "Septic Permit", "Hanger Permit", "Fence Permit", "Roof Permit", "HVAC Permit", "Demo Permit"]
TYPE_RE = re.compile(r"(?i)(" + "|".join(re.escape(t) for t in TYPES) + r"|[A-Za-z][A-Za-z/()\- ]{0,40}? Permit)\s*$")
VAL = re.compile(r"\s*\$([\d,]+\.\d\d)\s*$")
MONTH = re.compile(r"\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}\s*$")


def split(text):
    t = " ".join(text.split())
    t = MONTH.sub("", t)
    val = None
    m = VAL.search(t)
    if m:
        val, t = m.group(1), t[:m.start()]
    m = DT.search(t)
    applied = m.group(1) if m else None
    if m:
        t = t[:m.start()].strip()
    typ, addr = None, t
    m = TYPE_RE.search(t)
    if m:
        cand = m.group(1).strip()
        known = [x for x in TYPES if cand.lower().endswith(x.lower())]
        if known:
            cand = cand[len(cand) - len(known[0]):]
        typ = cand
        addr = t[:len(t) - len(cand)].strip()
    addr = CITY.sub("", addr).strip(" ,") if addr else addr
    return addr, typ, applied, val


def main():
    recs = records()
    roll = G.CityRoll({CODE})
    dcad = G.dcad_permit_numbers(CODE)
    remaining = set(json.load(open(os.path.join(G.PERMIT_PORTALS, "gap-buildings", "remaining-after-candrules.json")))["remaining"])
    seen, linked, cands, unl, reasons = {}, [], [], [], collections.Counter()
    for r in recs:
        k = r["num"].upper()
        if k in seen:
            seen[k]["duplicate_rows"].append("%s p%d" % (r["pkt"]["fileId"], r["page"]))
            continue
        addr, typ, applied, val = split(r["text"])
        pk = r["pkt"]
        obs = date.fromisoformat(pk["meetingDate"])
        dm = dcad.get(re.sub(r"\s+", "", k)) or dcad.get(k[:8]) or []
        out = {"jurisdictionKey": JUR, "source_system": "shady-shores-civicclerk-council-packet-permit-report",
               "source_url": pk["url"], "source_page": "https://shadyshorestx.portal.civicclerk.com/",
               "source_dataset_id": "%s-file%s" % (JUR, pk["fileId"]), "source_fetched_at": pk["fetchedAt"],
               "source_file_sha256": pk["sha256"], "source_meeting_date": pk["meetingDate"],
               "source_row_key": "file%s!p%d!%s" % (pk["fileId"], r["page"], k), "source_row_raw": r["num"] + " " + r["text"],
               "permit_number_raw": r["num"], "permit_number_normalized": k, "permit_number_normalization": "strip; upper",
               "application_date": G.date_field(applied, "Applied Date", obs),
               "issued_date": G.unavailable("report prints Applied Date only"),
               "final_date": G.unavailable("not printed"), "expiration_date": G.unavailable("not printed"),
               "status": None, "status_evidence_state": "unavailable", "permit_type": typ,
               "permit_type_evidence_state": "confirmed_present" if typ else "unknown", "description": None,
               "address_raw": addr, "valuation": val, "valuation_evidence_state": "confirmed_present" if val else "unavailable",
               "contractor_name_raw": None, "contractor_evidence_state": "unavailable",
               "contractor_license": None, "contractor_license_evidence_state": "unavailable",
               "in_dcad_issuer_by_number": bool(dm), "dcad_matches": dm, "duplicate_rows": [],
               "parcel_identifier": None, "link_rule_version": G.ADDR_ONE_PID}
        seen[k] = out
        al = roll.link(addr, CODE)
        out["address_key"], out["address_link_status"], out["candidate_pids_in_city"] = al["key"], al["status"], al["pids"]
        if al["status"] == "linked":
            out.update(parcel_identifier=al["pid"], parcel_identifier_kind="dcad_pid", link_rule=G.ADDR_ONE_PID,
                       is_gap_target=al["pid"] in remaining)
            linked.append(out); continue
        if al["status"] == "not_in_roll":
            sc = roll.street_candidates(addr, CODE)
            if len(sc) == 1:
                out["unlinked_reason"] = "suffix_missing_single_street_candidate"; out["candidate_pids_in_city"] = sc
                reasons[out["unlinked_reason"]] += 1; cands.append(out); continue
            out["unlinked_reason"] = "no_dcad_c34_situs_match" if not sc else "suffix_missing_ambiguous"
        else:
            out["unlinked_reason"] = {"no_address": "address_missing", "multiple_pids": "ambiguous_dcad_situs_match",
                                      "zip_differs": "zip_differs"}[al["status"]]
        reasons[out["unlinked_reason"]] += 1
        unl.append(out)
    gained = sorted({r["parcel_identifier"] for r in linked} & remaining, key=int)
    ad = sorted(r["application_date"]["value"] for r in seen.values() if r["application_date"]["value"])
    pk_files = {}
    for fn in os.listdir(os.path.join(HERE, "text-cache")):
        d = json.load(open(os.path.join(HERE, "text-cache", fn)))
        pk_files[d["fileId"]] = {"meetingDate": d["meetingDate"], "sha256": d["sha256"], "bytes": d["bytes"],
                                 "reportPages": [p["page"] for p in d["reportPages"]], "pdfKept": d["pdfKept"]}
    summary = {"routeKey": JUR, "adapterKey": "pdf-report-bulk-snapshot", "dcadIssuerCode": CODE,
               "sourceSystem": "shady-shores-civicclerk-council-packet-permit-report",
               "sourcePages": ["https://shadyshorestx.api.civicclerk.com/v1/Events"], "packetFiles": pk_files,
               "dedupe": "exact permit number", "linkRule": G.ADDR_ONE_PID + "; suffix-less street -> candidate only",
               "dcadRoll": {"file": G.NIGHTLY_1130, "sha256": roll.sha256},
               "counts": {"read": len(recs), "distinct_permit_numbers": len(seen), "linked": len(linked),
                          "candidates": len(cands), "unlinked": len(unl), "unlinked_by_reason": dict(reasons),
                          "in_dcad_c34_by_exact_number": sum(1 for r in seen.values() if r["in_dcad_issuer_by_number"]),
                          "linked_gap_targets_remaining": len(gained)},
               "gapTargetsGained": gained, "coverage": {"application_date": {"first": ad[0] if ad else None, "last": ad[-1] if ad else None}},
               "capability": {"permit_number": "confirmed_present", "address": "present (no ZIP, often no suffix)",
                              "permit_type": "present", "application_date": "present (Applied Date)",
                              "issued_date": "unavailable", "final_date": "unavailable", "status": "unavailable",
                              "valuation": "unavailable", "contractor_name": "unavailable", "contractor_license": "unavailable",
                              "parcel_identifier": "unavailable (address link only)"},
               "knownGaps": ["Only months whose Town Council packet carries the Permit Report table are covered; "
                             "packets without it are listed in packetFiles with empty reportPages",
                             "Permit portal (CivicGov) requires a login and was not used"]}
    d, s = G.write_snapshot(JUR, linked, cands, unl, summary)
    print(json.dumps(s["counts"]), s["coverage"], len(gained))


if __name__ == "__main__":
    main()
