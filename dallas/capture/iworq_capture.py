"""Sunnyvale iWorQ permit search: save result pages read from the browser pane.

Why no harvester: the Search button runs an invisible Google reCAPTCHA (onCaptchaSubmit). Claude does not
click Search or replay the token; the user runs each search in the Claude app's browser pane, then the rows
on the screen are read from the page (DOM -> JSON) and handed to this script one page at a time.

Screens: portal.iworq.net/SUNNYVALE/permits/600 (permits before 10/07/2024, full columns incl. Parcel # = DCAD
account) and /permits/603 (after 10/07/2024, fewer columns, no Parcel #).

Output: captures/permits/sunnyvale/<screen>/<searchField>_<start>_<end>_p<page>.json (one file per search+page)
        captures/permits/sunnyvale/manifest.jsonl (search terms, page, rows, total shown, fetched_at, sha256).
The reCAPTCHA token is never written. Re-saving the same search+page overwrites the file and adds a manifest line;
readers take the newest line per file.

Usage: iworq_capture.py save <page.json> [<page.json> ...]
       iworq_capture.py status
"""
import json, os, sys, hashlib, datetime

WD = os.environ["DALLAS_WORKDIR"]
OUT = f"{WD}/captures/permits/sunnyvale"
MAN = f"{OUT}/manifest.jsonl"
BASE = "https://portal.iworq.net/SUNNYVALE/permits"


def save(path):
    save_page(json.load(open(path)))


def done_pages(scr, field, start, end):
    """Pages of one search already saved (newest manifest line per file)."""
    last = {}
    for e in map(json.loads, open(MAN)) if os.path.exists(MAN) else []:
        last[e["file"]] = e
    return {e["page"] for e in last.values() if e["rows"] and e["screen"] == scr and e["search"]["searchField"] == field
            and e["search"]["startDate"] == start and e["search"]["endDate"] == end}


def save_page(p):
    scr, page = str(p["portal"]), int(p["page"])
    name = f"{p['searchField']}_{p.get('startDate') or ''}_{p.get('endDate') or ''}_p{page:04d}.json"
    os.makedirs(f"{OUT}/{scr}", exist_ok=True)
    fetched = p.get("fetched_at") or datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    params = {"searchField": p["searchField"], "search": p.get("search") or "", "startDate": p.get("startDate"),
              "endDate": p.get("endDate"), "page": page}
    doc = {"source": f"{BASE}/{scr}", "screen": scr, "search": params, "page": page, "last_page": p.get("last_page"),
           "total_shown": p.get("total_shown"), "headers": p["headers"], "rows": p["rows"], "fetched_at": fetched}
    body = json.dumps(doc, indent=1, ensure_ascii=False).encode()
    open(f"{OUT}/{scr}/{name}", "wb").write(body)
    ent = {"screen": scr, "search": params, "page": page, "rows": len(p["rows"]), "last_page": p.get("last_page"),
           "total_shown": p.get("total_shown"), "fetched_at": fetched, "file": f"{scr}/{name}",
           "sha256": hashlib.sha256(body).hexdigest(), "bytes": len(body)}
    with open(MAN, "a") as f:
        f.write(json.dumps(ent) + "\n")
    print(f"{scr} p{page}/{p.get('last_page')}: {len(p['rows'])} rows -> {name}")


def status():
    last = {}
    for e in map(json.loads, open(MAN)) if os.path.exists(MAN) else []:
        last[e["file"]] = e
    by = {}
    for e in last.values():
        k = (e["screen"], e["search"]["searchField"], e["search"]["startDate"], e["search"]["endDate"])
        by.setdefault(k, []).append(e)
    for k, es in sorted(by.items()):
        pages = sorted(e["page"] for e in es)
        lp = max((e["last_page"] or 0) for e in es)
        missing = sorted(set(range(1, lp + 1)) - set(pages))
        print(k, f"pages {len(pages)}/{lp}", f"rows {sum(e['rows'] for e in es)}",
              f"missing {missing[:10]}{'...' if len(missing) > 10 else ''}")


if __name__ == "__main__":
    if sys.argv[1:2] == ["save"]:
        for a in sys.argv[2:]:
            save(a)
    else:
        status()
