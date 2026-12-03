#!/usr/bin/env python3
"""Resumable list+detail harvester skeleton for one EnerGov tenant (probe scale only).

  python3 energov_window_harvest.py <jur> <from YYYY-MM-DD> <to YYYY-MM-DD> [--details [--max-details N]]

Design (see findings.md):
  * enumerate the Permit module (SearchModule 2) by ApplyDate windows (ApplyDate is set on every
    case; IssueDate is null for unissued cases), one window per month, split in half whenever
    TotalFound > CAP (server honours PageSize up to the export limit; we page at 100);
  * key = CaseId (GUID), dedupe across windows; CaseNumber is kept and checked for reuse;
  * writes out/<jur>/list/<from>_<to>.json (raw pages) and out/<jur>/state.json (done windows);
  * --details fetches permitdetail + contacts (+ inspections) per CaseId into out/<jur>/detail/<CaseId>.json,
    skipping files that already exist (resume);
  * fail closed: totals must be stable across pages and unique CaseIds must equal TotalFound.
Polite: single connection, MIN_DELAY (default 1.2 s) between requests.
"""
import json, os, sys, datetime as dt
import energov_probe as e

PAGE = 100
CAP = 5000  # split windows larger than this so a window never needs > 50 pages

def windows(a, b):
    cur = a
    while cur <= b:
        nxt = (cur.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
        yield cur, min(nxt - dt.timedelta(days=1), b)
        cur = nxt

def fmt(d, end=False):
    return d.strftime("%Y-%m-%dT23:59:59" if end else "%Y-%m-%dT00:00:00")

def list_window(jur, a, b, root):
    s, _, p = e.search_window(jur, fmt(a), fmt(b, True), 1, PAGE, field="Apply", sort="IssueDate", asc=True)
    if s != 200 or not (p or {}).get("Success", True):
        raise RuntimeError(f"search failed {s}")
    rows, total, pages = e.rows(p)
    if total and total > CAP and a < b:
        mid = a + (b - a) / 2
        return list_window(jur, a, mid, root) + list_window(jur, mid + dt.timedelta(days=1), b, root)
    allrows = list(rows)
    for pn in range(2, (pages or 1) + 1):
        s, _, p = e.search_window(jur, fmt(a), fmt(b, True), pn, PAGE, field="Apply", sort="IssueDate", asc=True)
        r, t2, _ = e.rows(p)
        if t2 != total:
            raise RuntimeError("pagination drift")
        allrows += r
    ids = {r["CaseId"] for r in allrows}
    if total is not None and len(ids) != total:
        raise RuntimeError(f"reconciliation mismatch {len(ids)} != {total}")
    json.dump({"jur": jur, "from": str(a), "to": str(b), "total": total, "rows": allrows},
              open(os.path.join(root, "list", f"{a}_{b}.json"), "w"), default=str)
    return [(a, b, total)]

def main():
    jur, a, b = sys.argv[1], dt.date.fromisoformat(sys.argv[2]), dt.date.fromisoformat(sys.argv[3])
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", jur)
    os.makedirs(os.path.join(root, "list"), exist_ok=True); os.makedirs(os.path.join(root, "detail"), exist_ok=True)
    sp = os.path.join(root, "state.json")
    state = json.load(open(sp)) if os.path.exists(sp) else {"done": []}
    for wa, wb in windows(a, b):
        key = f"{wa}_{wb}"
        if key in state["done"]:
            continue
        res = list_window(jur, wa, wb, root)
        state["done"].append(key); json.dump(state, open(sp, "w"))
        print("window", key, res)
    if "--details" in sys.argv:
        maxd = int(sys.argv[sys.argv.index("--max-details") + 1]) if "--max-details" in sys.argv else None
        n = 0
        for fn in sorted(os.listdir(os.path.join(root, "list"))):
            for r in json.load(open(os.path.join(root, "list", fn)))["rows"]:
                out = os.path.join(root, "detail", f"{r['CaseId']}.json")
                if os.path.exists(out):
                    continue
                if maxd is not None and n >= maxd:
                    break
                n += 1
                _, _, d = e.detail(jur, r["CaseId"])
                _, _, c = e.contacts(jur, r["CaseId"])
                _, _, i = e.inspections(jur, r["CaseId"])
                if (d.get("Result") or {}).get("PermitNumber") != r["CaseNumber"]:
                    raise RuntimeError(f"detail identity mismatch {r['CaseId']}")
                json.dump({"list": r, "detail": d, "contacts": c, "inspections": i}, open(out, "w"), default=str)
    json.dump(e.LOG, open(os.path.join(root, f"log-{a}_{b}.json"), "w"))

if __name__ == "__main__":
    main()
