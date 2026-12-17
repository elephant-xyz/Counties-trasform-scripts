"""Concurrency-1 benchmark of eTRAKiT search / list (CSV export) / detail routes.

usage: python3 benchmark.py <portal_key>   -> ../captures/bench_<portal_key>.json
Each portal is hit by one client, one request at a time, >= MIN_DELAY s apart.
"""
import csv
import io
import json
import os
import re
import statistics
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from etrakit_client import ETrakit, PORTALS, MIN_DELAY  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))

PLAN = {
    # (search_by, operator, value) windows that are below each portal's cap
    "flower_mound": {
        "windows": [("Permit_Main.APPLIED", "EQUALS", d) for d in
                    ["06/14/2000", "03/05/2003", "09/12/2007", "02/09/2011", "05/14/2014",
                     "08/16/2017", "10/14/2020", "04/12/2023", "07/16/2025", "11/18/2026"]],
        "details": ["PC-12-1495", "SFD-11-3479", "UMB13-01284", "HVAC19-08428", "FO21-09413",
                    "FR22-07458", "OFF23-01796", "WH24-05472", "HVAC25-04559", "CO26-00175"],
    },
    "frisco": {
        "windows": [("Permit_Main.PERMIT_NO", "BEGINS WITH", p) for p in
                    ["B99-01", "B03-02", "B08-08", "B11-20", "B14-15", "B17-055", "B18-034", "B24-048",
                     "ROOF25-003", "M25-000"]],
        "details": ["B08-0805", "B08-1947", "B11-2056", "B13-3811", "B14-1584", "P15-0426", "B17-05574",
                    "B18-03491", "B24-04821", "ROOF25-00390"],
    },
    "the_colony": {
        "windows": [("Permit_Main.PERMIT_NO", "BEGINS WITH", p) for p in
                    ["B0209-00", "0611-01", "0907-01", "1107-02", "1401-04", "1411-00", "1805-02",
                     "2403-00", "2504-02", "2611-02"]],
        "details": ["1401-0426", "1107-0208", "2506-0015", "0908-0181", "B0209-0015"],
    },
}


def export(c):
    data = dict(c.state)
    data.update(c.form)
    data.update({"ctl00$cplMain$btnExportToExcel": "", "__EVENTTARGET": "", "__EVENTARGUMENT": ""})
    wait = MIN_DELAY - (time.time() - c.last)
    if wait > 0:
        time.sleep(wait)
    t0 = time.time()
    err, rows, status, nbytes = None, None, None, 0
    try:
        r = c.s.post(c.url, data=data, timeout=120)
        status, nbytes = r.status_code, len(r.content)
        if "csv" in r.headers.get("content-type", ""):
            rows = list(csv.DictReader(io.StringIO(r.content.decode("utf-8-sig"))))
    except Exception as e:  # noqa: BLE001
        err = type(e).__name__
    c.last = time.time()
    c.log.append({"kind": "export_csv", "status": status, "seconds": round(time.time() - t0, 3),
                  "bytes": nbytes, "error": err, "blocked": False, "rows": len(rows) if rows is not None else None})
    return rows


def stats(log, kind):
    xs = [x for x in log if x["kind"] == kind]
    if not xs:
        return None
    secs = [x["seconds"] for x in xs]
    return {"n": len(xs), "mean_s": round(statistics.mean(secs), 3), "p50_s": round(statistics.median(secs), 3),
            "max_s": round(max(secs), 3), "mean_bytes": int(statistics.mean(x["bytes"] for x in xs)),
            "errors": sum(1 for x in xs if x["error"] or (x["status"] or 0) >= 400),
            "http_429": sum(1 for x in xs if x["status"] == 429),
            "challenged": sum(1 for x in xs if x["blocked"])}


def main():
    key = sys.argv[1]
    plan = PLAN[key]
    c = ETrakit(PORTALS[key])
    t_start = time.time()
    st, body = c.open()
    window_results = []
    for by, op, val in plan["windows"]:
        st, b = c.search(by, op, val)
        _, rows = c.grid()
        challenged = "TSPD" in b and len(b) < 20000
        exp = export(c) if rows else []
        window_results.append({"window": [by, op, val], "grid_rows_p1": len(rows),
                               "export_rows": len(exp) if exp is not None else None, "challenged": challenged})
    detail_results = []
    for pn in plan["details"]:
        d = ETrakit(PORTALS[key] + "?activityNo=" + pn, log=c.log)
        d.s = c.s
        d.last = c.last
        st, b = d._req("GET", "detail_get")
        c.last = d.last
        t = d.detail_text()
        detail_results.append({"permitNumber": pn, "status": st, "has_permit_info": "Applied Date" in t,
                               "has_contacts": bool(re.search(r"Contact Type Name", t)),
                               "has_inspections": "Scheduled Date" in t})
    # list paging route (grid pages) for comparison
    by, op, val = plan["windows"][0]
    c.search(by, op, val)
    c._post("list_page", {"__EVENTTARGET": "ctl00$cplMain$rgSearchRslts",
                          "__EVENTARGUMENT": "FireCommand:ctl00$cplMain$rgSearchRslts$ctl00;Page;next"})
    elapsed = time.time() - t_start
    out = {"portal": key, "url": PORTALS[key], "concurrency": 1, "min_delay_s": MIN_DELAY,
           "observedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"), "elapsed_s": round(elapsed, 1),
           "requests": len(c.log),
           "stats": {k: stats(c.log, k) for k in ("bootstrap", "search", "export_csv", "detail_get", "list_page")},
           "windows": window_results, "details": detail_results, "log": c.log}
    json.dump(out, open(os.path.join(HERE, "..", "captures", f"bench_{key}.json"), "w"), indent=1)
    print(json.dumps({k: out[k] for k in ("portal", "elapsed_s", "requests", "stats")}, indent=1))
    print(json.dumps(window_results))
    print(json.dumps(detail_results))


if __name__ == "__main__":
    main()
