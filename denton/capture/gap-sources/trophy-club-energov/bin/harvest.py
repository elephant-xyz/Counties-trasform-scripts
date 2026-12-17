"""Anonymous harvest of every permit from the Town of Trophy Club, TX EnerGov Self Service.

Adapted from oracle-jobs/tx-denton/permit-portals/energov/harvest/egcommon.py (same headers,
same search-criteria template). One request at a time, >= 1.5 s apart. Standard library only.

Usage: python3 -I bin/harvest.py   (run from anywhere; paths are absolute)
"""
import datetime
import json
import os
import sys
import time
import urllib.error
import urllib.request

OUT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://energovweb.trophyclub.org/energovprod/selfservice"
SEARCH = BASE + "/api/energov/search/search"
SOURCE_URL = BASE + "#/search"
TEMPLATE = "~/oracle-jobs/tx-denton/permit-portals/energov/search-template.json"
TENANT = "TrophyClubTXProd"
PAGE_SIZE = 100
DELAY = 1.5
HEADERS = {
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Content-Type": "application/json;charset=utf-8",
    "tenantId": "1",
    "tenantName": TENANT,
    "Tyler-TenantUrl": TENANT,
    "Tyler-Tenant-Culture": "en-US",
}


def utcnow():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def body(page):
    with open(TEMPLATE) as f:
        b = json.load(f)
    common = dict(PageNumber=page, PageSize=PAGE_SIZE, SortBy="PermitNumber.keyword", SortAscending=True)
    b.update(Keyword="", ExactMatch=True, SearchModule=2, FilterModule=1, **common)
    b["PermitCriteria"].update(ApplyDateFrom=None, ApplyDateTo=None, **common)
    return b


def post(b):
    data = json.dumps(b).encode()
    for attempt, wait in enumerate([5, 15, 45, 120, None]):
        req = urllib.request.Request(SEARCH, data=data, headers=HEADERS, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                raw = r.read()
            p = json.loads(raw)
            if p.get("Success", True):
                return raw, p
            err = p.get("ErrorMessage")
        except (urllib.error.URLError, ValueError, TimeoutError) as e:
            err = e
        if wait is None:
            sys.exit(f"giving up on page {b['PageNumber']}: {err}")
        print(f"retry page {b['PageNumber']} after {err}", flush=True)
        time.sleep(wait)


def main():
    pages_dir = os.path.join(OUT, "raw", "search-pages")
    os.makedirs(pages_dir, exist_ok=True)
    seen, rows, total, npages, page = set(), [], None, None, 1
    while npages is None or page <= npages:
        b = body(page)
        raw, p = post(b)
        fetched = utcnow()
        with open(os.path.join(pages_dir, f"page-{page:04d}.json"), "wb") as f:
            f.write(raw)
        res = p.get("Result") or {}
        if total is None:
            total, npages = res.get("TotalFound"), res.get("TotalPages")
            print(f"portal TotalFound={total} TotalPages={npages}", flush=True)
        for r in res.get("EntityResults") or []:
            if r.get("CaseId") in seen:
                continue
            seen.add(r.get("CaseId"))
            r["_source_url"] = SOURCE_URL
            r["_fetched_at"] = fetched
            rows.append(r)
        print(f"page {page}/{npages} unique={len(rows)}", flush=True)
        page += 1
        time.sleep(DELAY)

    with open(os.path.join(OUT, "raw", "trophy-club-permits.jsonl"), "w") as f:
        for r in rows:
            f.write(json.dumps(r, sort_keys=True) + "\n")
    dates = sorted(d[:10] for r in rows for d in [r.get("ApplyDate") or r.get("IssueDate")] if d)
    with open(os.path.join(OUT, "RUN_COMPLETE.json"), "w") as f:
        json.dump({"count": len(rows), "portal_total_reported": total,
                   "date_min": dates[0] if dates else None, "date_max": dates[-1] if dates else None,
                   "date_basis": "ApplyDate, falling back to IssueDate",
                   "pages": npages, "page_size": PAGE_SIZE, "finished_at": utcnow()}, f, indent=2)
    print(f"done: {len(rows)} unique of {total}", flush=True)


if __name__ == "__main__":
    main()
