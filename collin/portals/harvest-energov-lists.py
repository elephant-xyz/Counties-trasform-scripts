"""Harvest every permit-list record from a Tyler EnerGov city portal.

The anonymous search ignores filters and caps each search at 10,000 results, so the
harvester partitions by keyword: each keyword is read sorted ascending and descending by
permit number (covers up to 20,000 results). Keywords come from years and from the tokens
of permit numbers already seen. Phrases ("<token> <year>") split keywords over 20,000.
It stops only when the unique permits collected equal the portal's total.

Writes (outside Git) to run/data/permits-portals/<city>/:
  pages/<n>.json.gz   every raw search response page (evidence)
  permits.jsonl       one line per unique CaseId (the raw entity result)
  harvest.json        totals, keywords used, coverage check

Usage: python3 -I portals/harvest-energov-lists.py <city> [delay_seconds]
"""
import gzip, json, os, re, sys, time, datetime
sys.path.insert(0, os.path.dirname(__file__))
from energov import Client, CAP

city = sys.argv[1]
delay = float(sys.argv[2]) if len(sys.argv) > 2 else 0.5
out = os.path.join(os.path.dirname(__file__), "..", "run", "data", "permits-portals", city)
os.makedirs(os.path.join(out, "pages"), exist_ok=True)
c = Client(city, delay)
total, _ = c.search("", 1, 1)
permits, page_no, done_kw, kw_totals = {}, 0, set(), {}
# resume: seed from pages already written by an earlier run
import glob
for pg in sorted(glob.glob(os.path.join(out, "pages", "*.json.gz"))):
    d = json.load(gzip.open(pg))
    page_no = max(page_no, int(os.path.basename(pg).split(".")[0]))
    for r in d["results"]:
        permits.setdefault(r["CaseId"], r)
    if d.get("page") == 1:
        done_kw.add(d["keyword"])
print(city, "total", total, "resumed", len(permits), "pages", page_no, flush=True)


def read_keyword(kw):
    global page_no
    n, _ = c.search(kw, 1, 1)
    kw_totals[kw] = n
    if n == 0:
        return n
    if n > 2 * CAP:
        print(f"  {kw!r}: {n} over cap, split later", flush=True)
        return n  # caller splits further
    for asc in (True, False):
        want = min(n, CAP)
        page = 1
        while (page - 1) * 500 < want:
            got_n, rows = c.search(kw, page, 500, asc)
            page_no += 1
            with gzip.open(os.path.join(out, "pages", f"{page_no:05d}.json.gz"), "wt") as f:
                json.dump({"keyword": kw, "asc": asc, "page": page, "found": got_n, "results": rows,
                           "retrieved_at": datetime.datetime.utcnow().isoformat() + "Z"}, f)
            for r in rows:
                permits.setdefault(r["CaseId"], r)
            if not rows:
                break
            page += 1
        if n <= CAP:
            break  # one pass covers it
    print(f"  {kw!r}: {n} -> unique {len(permits)}/{total}", flush=True)
    return n


def tokens():
    seen = {}
    for r in permits.values():
        for t in re.split(r"[^A-Za-z0-9]+", r.get("CaseNumber") or ""):
            if t and not t.isdigit() or (t.isdigit() and len(t) in (2, 4)):
                seen[t.upper()] = seen.get(t.upper(), 0) + 1
    return [t for t, _ in sorted(seen.items(), key=lambda x: -x[1])]


def prefix_year_queue():
    # "RES2023-01-0001" -> token RES2023; legacy "HTE-Permit-04-12345" -> phrase HTE-Permit-04
    pre = {re.match(r"[A-Z]+", t).group(0) for t in tokens() if re.match(r"^[A-Z]+\d{4}$", t)}
    q = [f"HTE-Permit-{y:02d}" for y in list(range(85, 100)) + list(range(0, 28))]
    return q + [f"{p}{y}" for p in sorted(pre) for y in range(2027, 1989, -1)]


queue = [str(y) for y in range(2027, 1989, -1)] + [f"{y:02d}" for y in range(27, -1, -1)]
if permits:
    queue = prefix_year_queue() + queue
over = []
rounds = 0
while len(permits) < total and rounds < 6:
    rounds += 1
    for kw in queue:
        if kw in done_kw or len(permits) >= total:
            continue
        done_kw.add(kw)
        n = read_keyword(kw)
        if n > 2 * CAP:
            over.append(kw)
    # split oversized keywords with phrases, then discover new tokens
    alpha = [t for t in tokens() if not t.isdigit()][:60]
    queue = [f"{a} {o}" for o in over for a in alpha] + [f"{o} {a}" for o in over for a in alpha] + tokens()
    over = []

summary = {"city": city, "portal": c.portal, "total_reported": total, "unique_collected": len(permits),
           "complete": len(permits) >= total, "pages": page_no, "keywords": kw_totals,
           "finished_at": datetime.datetime.utcnow().isoformat() + "Z"}
with open(os.path.join(out, "permits.jsonl"), "w") as f:
    for r in permits.values():
        f.write(json.dumps(r, sort_keys=True) + "\n")
json.dump(summary, open(os.path.join(out, "harvest.json"), "w"), indent=1)
print(json.dumps({k: v for k, v in summary.items() if k != "keywords"}))
