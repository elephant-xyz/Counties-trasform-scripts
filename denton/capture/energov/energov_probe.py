#!/usr/bin/env python3
"""Polite anonymous probe for Tyler EnerGov Civic Access (CSS) portals.

Usage:
  python3 energov_probe.py tenant <jur>
  python3 energov_probe.py number <jur> <permit-number>      # exact keyword search, all modules filtered to permits
  python3 energov_probe.py window <jur> <issueFrom> <issueTo> [page] [pageSize]  # permit module, issue-date window
  python3 energov_probe.py detail <jur> <caseId>
Requests are serialized with >= MIN_DELAY seconds between them.
"""
import json, sys, time, os, copy
import requests

HERE = os.path.dirname(os.path.abspath(__file__))
JUR = {
  "denton-county": ("https://dentoncountytx-energovweb.tylerhost.net/apps/selfservice", "Denton County", "Denton County"),
  "corinth": ("https://cityofcorinthtx-energovweb.tylerhost.net/apps/selfservice", "cityofcorinthtxprod", "cityofcorinthtxprod"),
  "prosper": ("https://prospertx-energovweb.tylerhost.net/apps/SelfService", "ProsperTXProd", "ProsperTXProd"),
  "southlake": ("https://energov.cityofsouthlake.com/EnerGov_Prod/SelfService", "EnerGovProd", "home"),
  "coppell": ("https://energovcss.coppelltx.gov/EnerGovProd/SelfService", "CoppellTXCSSProd", "CoppellTXCSSProd"),
}
MIN_DELAY = float(os.environ.get("MIN_DELAY", "1.2"))
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
_last = [0.0]
S = requests.Session()
LOG = []

def _wait():
    d = _last[0] + MIN_DELAY - time.time()
    if d > 0: time.sleep(d)

def call(jur, method, path, body=None):
    base, tname, turl = JUR[jur]
    h = {"User-Agent": UA, "Accept": "application/json, text/plain, */*",
         "Content-Type": "application/json;charset=utf-8",
         "tenantId": "1", "tenantName": tname, "Tyler-TenantUrl": turl, "Tyler-Tenant-Culture": "en-US"}
    _wait()
    t0 = time.time()
    try:
        r = S.request(method, f"{base}/{path}", headers=h, data=json.dumps(body) if body is not None else None, timeout=60)
        status, txt = r.status_code, r.text
    except Exception as e:
        status, txt = -1, str(e)
    dt = time.time() - t0
    _last[0] = time.time()
    LOG.append({"jur": jur, "path": path.split("?")[0], "status": status, "sec": round(dt, 3), "bytes": len(txt)})
    try:
        return status, dt, json.loads(txt)
    except Exception:
        return status, dt, {"_raw": txt[:500]}

def template():
    return json.load(open(os.path.join(HERE, "search-template.json")))

def search_number(jur, num):
    b = template(); b.update(Keyword=num.strip(), ExactMatch=True, SearchModule=1, FilterModule=2, PageNumber=1, PageSize=10)
    return call(jur, "POST", "api/energov/search/search", b)

def search_window(jur, frm, to, page=1, size=100, field="Issue", sort="IssueDate", asc=True):
    b = template(); b.update(Keyword="", ExactMatch=True, SearchModule=2, FilterModule=1, PageNumber=page, PageSize=size, SortBy=sort, SortAscending=asc)
    b["PermitCriteria"].update({f"{field}DateFrom": frm, f"{field}DateTo": to, "PageNumber": page, "PageSize": size, "SortBy": sort, "SortAscending": asc})
    return call(jur, "POST", "api/energov/search/search", b)

def detail(jur, case_id):
    return call(jur, "POST", "api/energov/permits/permitdetail", {"EntityId": case_id, "ModuleId": 1})

def contacts(jur, case_id):
    return call(jur, "POST", "api/energov/entity/contacts/search/search",
                {"PageNumber": 1, "PageSize": 50, "SortField": "", "IsSortedInAscendingOrder": True, "ModuleId": 1, "EntityId": case_id})

def inspections(jur, case_id):
    return call(jur, "POST", "api/energov/entity/inspections/search/search",
                {"PageNumber": 1, "PageSize": 50, "SortField": "", "IsSortedInAscendingOrder": True, "ModuleId": 1, "EntityId": case_id})

def rows(payload):
    res = (payload or {}).get("Result") or {}
    return res.get("EntityResults") or [], res.get("TotalFound"), res.get("TotalPages")

if __name__ == "__main__":
    cmd, jur = sys.argv[1], sys.argv[2]
    if cmd == "tenant":
        print(call(jur, "GET", "api/tenants/gettenantslist")[2]["Result"][0]["TenantName"])
    elif cmd == "number":
        s, dt, p = search_number(jur, sys.argv[3]); r, tot, _ = rows(p)
        print(s, round(dt, 2), tot, json.dumps([{k: x.get(k) for k in ("CaseId", "CaseNumber", "CaseType", "CaseStatus", "ApplyDate", "IssueDate", "FinalDate", "MainParcel", "AddressDisplay")} for x in r], default=str))
    elif cmd == "window":
        s, dt, p = search_window(jur, sys.argv[3], sys.argv[4], int(sys.argv[5]) if len(sys.argv) > 5 else 1, int(sys.argv[6]) if len(sys.argv) > 6 else 10)
        r, tot, pages = rows(p); print(s, round(dt, 2), tot, pages, json.dumps(r[:2], default=str)[:3000])
    elif cmd == "detail":
        print(json.dumps(detail(jur, sys.argv[3])[2], default=str)[:6000])
