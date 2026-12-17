#!/usr/bin/env python3
"""Henderson / North Las Vegas: add the cases that have no permitdetail capture, from the recorded search (list) pages.
Reads the detail scan (clark-energov-scan.py output) for the case_ids already covered, then appends one compact record
per remaining case in the same shape, with the list page's recorded POST as source_http_request and the case's own
CaseId as request_identifier. Only fields the list page prints are mapped (list name -> detail name):
CaseNumber->PermitNumber, CaseType->PermitType, CaseStatus->PermitStatus, CaseWorkclass->WorkClassName,
FinalDate->FinalizeDate, AddressDisplay->MainAddress, MainParcel->MainParcelNumber; dates/Description as printed.
usage: clark-energov-listonly.py <city> <detail_scan.ndjson> <out_combined.ndjson>"""
import gzip, json, os, sys, collections
city, scan, out = sys.argv[1:4]
R = os.path.expanduser(f"~/oracle-runtime/data/artifacts/permits/clark/full-20261128-permits/{city}/raw/list")
have = set(); st = collections.Counter()
with open(out, "w") as o:
    for line in open(scan):
        have.add(json.loads(line)["case_id"].lower()); o.write(line); st["detail"] += 1
    for f in sorted(os.listdir(R)):
        if not f.endswith(".ndjson.gz"): continue
        try:
            for line in gzip.open(f"{R}/{f}", "rt"):
                if not line.strip(): continue
                x = json.loads(line)
                if (x.get("response") or {}).get("status") != 200: st["list_non200"] += 1; continue
                try: ents = json.loads(x["bodyText"])["Result"]["EntityResults"]
                except Exception: st["list_unparsable"] += 1; continue
                for e in ents or []:
                    if e.get("ModuleName") != 2: st["not_permit_module"] += 1; continue
                    cid = (e.get("CaseId") or "").lower()
                    if not cid or cid in have: continue
                    have.add(cid)
                    r = {"PermitId": e.get("CaseId"), "PermitNumber": e.get("CaseNumber"), "PermitType": e.get("CaseType"),
                         "PermitStatus": e.get("CaseStatus"), "IssueDate": e.get("IssueDate"), "ExpireDate": e.get("ExpireDate"),
                         "FinalizeDate": e.get("FinalDate"), "ApplyDate": e.get("ApplyDate"), "WorkClassName": e.get("CaseWorkclass"),
                         "Description": e.get("Description"), "MainAddress": e.get("AddressDisplay"), "MainParcelNumber": e.get("MainParcel")}
                    o.write(json.dumps({"case_id": e.get("CaseId"), "phase": "list", "file": f"list/{f}", "request": x["request"],
                                        "response": {k: x["response"].get(k) for k in ("status", "sha256", "bytes")},
                                        "fetchedAt": x.get("fetchedAt"), "r": r}, separators=(",", ":")) + "\n")
                    st["list_only_added"] += 1
        except EOFError: st["truncated_gz"] += 1
print(json.dumps({"city": city, **st}))
