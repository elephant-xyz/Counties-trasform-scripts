"""Harvest every permit from an eTRAKiT public portal by permit-number prefix.

The public search caps results at 1,000 and its CSV export returns every row of the
current search (permit no, parent project, site address, contractor name, record id),
but no dates. A prefix whose search shows rows is exported; an export of exactly
1,000 rows is split into prefix + each next character. A prefix whose grid shows
no rows costs one request. Resumable: finished prefixes are journaled.

Writes (outside Git) to run/data/permits-portals/<city>/:
  exports/<prefix>.csv   raw CSV of each leaf search
  journal.jsonl          {"prefix","rows","split"} per finished prefix
  permits.jsonl          unique permits (by RECORDID, else PERMIT NO)
  harvest.json           summary

Usage: python3 -I portals/harvest-etrakit.py <city> <base_url> [delay]
"""
import csv, io, json, os, re, sys, datetime, urllib.parse, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
from etrakit import Client, fields

city, base = sys.argv[1], sys.argv[2]
delay = float(sys.argv[3]) if len(sys.argv) > 3 else 1.0
out = os.path.join(os.path.dirname(__file__), "..", "run", "data", "permits-portals", city)
os.makedirs(os.path.join(out, "exports"), exist_ok=True)
CAP = 1000
CHARS = list("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-")
journal_path = os.path.join(out, "journal.jsonl")
done = {}
if os.path.exists(journal_path):
    for l in open(journal_path):
        j = json.loads(l); done[j["prefix"]] = j
c = Client(base, delay)
searches = 0


def safe(p):
    return re.sub(r"[^A-Za-z0-9-]", "_", p) or "_root"


def run(prefix):
    global c, searches
    if prefix in done:
        return done[prefix]
    for attempt in range(3):
        try:
            page = c.search("Permit_Main.PERMIT_NO", "BEGINS WITH", prefix)
            break
        except Exception:
            c = Client(base, delay)  # fresh session
    else:
        raise SystemExit(f"search failed: {prefix}")
    searches += 1
    if not re.search(r'class="rg(?:Alt)?Row"', page):
        rec = {"prefix": prefix, "rows": 0, "split": False}
    else:
        for attempt in range(4):
            try:
                f = fields(c.page); f.update({"__EVENTTARGET": "ctl00$cplMain$btnExportToExcel", "__EVENTARGUMENT": ""})
                body = c.op.open(urllib.request.Request(c.base + "/Search/permit.aspx", data=urllib.parse.urlencode(f).encode()), timeout=300).read()
                break
            except Exception:
                if attempt == 3:
                    raise
                import time as _t; _t.sleep(60 * (attempt + 1))
                c = Client(base, delay)  # fresh session, then repeat the search
                c.search("Permit_Main.PERMIT_NO", "BEGINS WITH", prefix)
        text = body.decode("utf-8-sig", "replace")
        rows = list(csv.DictReader(io.StringIO(text)))
        split = len(rows) >= CAP
        if not split:
            open(os.path.join(out, "exports", safe(prefix) + ".csv"), "w").write(text)
        # next characters seen in this (possibly truncated) result that CHARS lacks
        nxt = {(r.get("PERMIT NO") or "")[len(prefix):len(prefix) + 1].upper() for r in rows} - {""}
        extra = sorted(nxt - set(CHARS))
        if prefix[-1].isdigit():
            extra = sorted(nxt - set("0123456789-"))  # letters after a digit, e.g. "B14A"
        elif prefix[-1] == "-":
            extra = sorted(nxt - set("0123456789"))   # e.g. "ROW19-A..." if it exists
        rec = {"prefix": prefix, "rows": len(rows), "split": split, "extra_chars": extra}
    with open(journal_path, "a") as j:
        j.write(json.dumps(rec) + "\n")
    done[prefix] = rec
    if searches % 50 == 0:
        print(f"searches {searches}, last {prefix!r} rows {rec['rows']}", flush=True)
    return rec


stack = [ch for ch in reversed(CHARS)]
while stack:
    p = stack.pop()
    r = run(p)
    if r["split"]:
        # after a digit, permit numbers continue with a digit or a separator; any other
        # character seen in the capped result is added through extra_chars
        # after a hyphen the sequence number follows: digits, plus any character seen
        base_chars = list("0123456789-") if p[-1].isdigit() else list("0123456789") if p[-1] == "-" else CHARS
        extra = [ch for ch in r.get("extra_chars", []) if ch not in base_chars]
        stack.extend(p + ch for ch in reversed(base_chars + extra))

permits = {}
for name in sorted(os.listdir(os.path.join(out, "exports"))):
    for row in csv.DictReader(open(os.path.join(out, "exports", name))):
        key = row.get("RECORDID") or row.get("PERMIT NO")
        permits.setdefault(key, row)
with open(os.path.join(out, "permits.jsonl"), "w") as f:
    for r in permits.values():
        f.write(json.dumps(r, sort_keys=True) + "\n")
leaf_rows = sum(j["rows"] for j in done.values() if not j["split"])
summary = {"city": city, "portal": base, "prefix_searches": len(done), "leaf_rows": leaf_rows,
           "unique_permits": len(permits), "finished_at": datetime.datetime.utcnow().isoformat() + "Z",
           "note": "no portal-wide total is shown; completeness = every leaf prefix under the 1,000 cap"}
json.dump(summary, open(os.path.join(out, "harvest.json"), "w"), indent=1)
print(json.dumps(summary))
