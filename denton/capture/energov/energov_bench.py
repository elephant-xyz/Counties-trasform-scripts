#!/usr/bin/env python3
"""Discovery + benchmark run for one EnerGov jurisdiction at concurrency 1.
Usage: python3 energov_bench.py <jur>   -> writes bench-<jur>.json
"""
import json, sys, time, statistics
import energov_probe as e

jur = sys.argv[1]
out = {"jurisdiction": jur, "base": e.JUR[jur][0], "started": time.strftime("%Y-%m-%dT%H:%M:%S%z")}

s, dt, p = e.call(jur, "GET", "api/tenants/gettenantslist")
out["tenant"] = {"status": s, "sec": round(dt, 2), "TenantName": (p.get("Result") or [{}])[0].get("TenantName")}
s, dt, p = e.call(jur, "GET", "api/energov/dashboard/getcaselimitforexportexcel")
out["exportCaseLimit"] = p.get("Result") if isinstance(p, dict) else None

# totals
s, dt, p = e.search_window(jur, None, None, 1, 1, sort="PermitNumber.keyword")
out["totalNoFilter"] = e.rows(p)[1]
s, dt, p = e.search_window(jur, "1900-01-01T00:00:00", "2030-12-31T23:59:59", 1, 1)
out["totalWithIssueDate"] = e.rows(p)[1]
s, dt, p = e.search_window(jur, "1900-01-01T00:00:00", "2030-12-31T23:59:59", 1, 1, field="Apply", sort="ApplyDate")
out["totalWithApplyDate"] = e.rows(p)[1]

def edge(field, sort, asc):
    s, dt, p = e.search_window(jur, "1900-01-01T00:00:00", "2030-12-31T23:59:59", 1, 5, field=field, sort=sort, asc=asc)
    return [{k: x.get(k) for k in ("CaseNumber", "CaseType", "ApplyDate", "IssueDate", "FinalDate", "MainParcel")} for x in e.rows(p)[0]]
out["earliestIssue"] = edge("Issue", "IssueDate", True)
out["latestIssue"] = edge("Issue", "IssueDate", False)
out["earliestApply"] = edge("Apply", "ApplyDate", True)

# per-year counts by issue date and apply date
yc = {}
for y in range(1990, 2027):
    s, dt, p = e.search_window(jur, f"{y}-01-01T00:00:00", f"{y}-12-31T23:59:59", 1, 1)
    yi = e.rows(p)[1]
    s, dt, p = e.search_window(jur, f"{y}-01-01T00:00:00", f"{y}-12-31T23:59:59", 1, 1, field="Apply", sort="ApplyDate")
    yc[y] = {"issued": yi, "applied": e.rows(p)[1]}
out["yearCounts"] = yc

# page size test on the most recent full year
ps = {}
for size in (10, 100, 500, 1000):
    s, dt, p = e.search_window(jur, "2025-01-01T00:00:00", "2025-03-31T23:59:59", 1, size)
    r, tot, pages = e.rows(p)
    ps[size] = {"status": s, "sec": round(dt, 2), "returned": len(r), "total": tot, "pages": pages, "bytes": e.LOG[-1]["bytes"]}
out["pageSizeTest"] = ps

# DCAD sample exact-number tests
sample = json.load(open("dcad-test-sample.json"))[jur]
tests = []
found_refs = []
for d in sample:
    s, dt, p = e.search_number(jur, d["permitNumber"])
    r, tot, _ = e.rows(p)
    hit = [x for x in r if (x.get("CaseNumber") or "").strip().upper() == d["permitNumber"].strip().upper()]
    t = {"permitNumber": d["permitNumber"], "dcadIssue": (d["issueDate"] or "")[:10], "dcadPID": d["pID"], "issuer": d["issuer"],
         "status": s, "sec": round(dt, 2), "totalFound": tot, "exactHit": bool(hit)}
    if hit:
        h = hit[0]
        t.update(portalIssue=(h.get("IssueDate") or "")[:10], portalApply=(h.get("ApplyDate") or "")[:10], portalType=h.get("CaseType"),
                 portalParcel=h.get("MainParcel"), parcelEqualsPID=str(h.get("MainParcel") or "").strip() == str(d["pID"]),
                 address=h.get("AddressDisplay"), caseId=h.get("CaseId"))
        found_refs.append(h.get("CaseId"))
    tests.append(t)
out["dcadSampleTests"] = tests

# parcel search on 3 DCAD pIDs
pt = []
for d in sample[-3:]:
    b = e.template(); b.update(Keyword="", ExactMatch=True, SearchModule=2, FilterModule=1, PageNumber=1, PageSize=50, SortBy="IssueDate", SortAscending=True)
    b["PermitCriteria"].update(ParcelNumber=str(d["pID"]), PageNumber=1, PageSize=50)
    s, dt, p = e.call(jur, "POST", "api/energov/search/search", b)
    r, tot, _ = e.rows(p)
    pt.append({"pID": d["pID"], "status": s, "sec": round(dt, 2), "total": tot, "numbers": [x.get("CaseNumber") for x in r][:20],
               "allParcelMatch": all(str(x.get("MainParcel")) == str(d["pID"]) for x in r)})
out["parcelSearchTests"] = pt

# detail / contacts / inspections on up to 6 found refs (else most recent permits)
if len(found_refs) < 6:
    s, dt, p = e.search_window(jur, "2025-06-01T00:00:00", "2025-12-31T23:59:59", 1, 6)
    found_refs += [x["CaseId"] for x in e.rows(p)[0]]
dets = []
for cid in found_refs[-6:]:
    s1, d1, p1 = e.detail(jur, cid)
    s2, d2, p2 = e.contacts(jur, cid)
    s3, d3, p3 = e.inspections(jur, cid)
    r1 = p1.get("Result") or {}
    c = p2.get("Result")
    dets.append({"caseId": cid, "detailStatus": s1, "detailSec": round(d1, 2), "detailSuccess": p1.get("Success"),
                 "fields": {k: r1.get(k) for k in ("PermitNumber", "PermitType", "WorkClassName", "PermitStatus", "ApplyDate", "IssueDate", "FinalizeDate", "ExpireDate", "Description", "MainAddress", "MainParcelNumber", "Value", "SquareFeet")},
                 "contactsSec": round(d2, 2), "contactsSuccess": p2.get("Success"), "contactsError": p2.get("ErrorMessage"),
                 "contacts": [{k: x.get(k) for k in ("ContactTypeName", "FirstName", "LastName", "GlobalEntityName", "CompanyName", "IsIndividual")} for x in (c if isinstance(c, list) else (c or {}).get("EntityResults", []) if isinstance(c, dict) else [])][:10] if c else None,
                 "contactsRawKeys": (list(c[0].keys()) if isinstance(c, list) and c else None),
                 "inspSec": round(d3, 2), "inspSuccess": p3.get("Success"), "inspError": p3.get("ErrorMessage"),
                 "inspResultSample": json.dumps(p3.get("Result"), default=str)[:800] if p3.get("Result") else None})
out["detailTests"] = dets

# latency summary
by = {}
for l in e.LOG:
    by.setdefault(l["path"], []).append(l)
out["latency"] = {k: {"n": len(v), "median_s": round(statistics.median(x["sec"] for x in v), 2), "p90_s": round(sorted(x["sec"] for x in v)[int(0.9 * (len(v) - 1))], 2),
                       "errors": sum(1 for x in v if x["status"] != 200), "http429": sum(1 for x in v if x["status"] == 429)} for k, v in by.items()}
out["requests"] = len(e.LOG)
out["finished"] = time.strftime("%Y-%m-%dT%H:%M:%S%z")
json.dump(out, open(f"bench-{jur}.json", "w"), indent=1, default=str)
print(jur, "done", len(e.LOG), "requests")
