"""Probe historical boundaries with capped searches (concurrency 1). usage: probe_history.py <portal> <queries.json>"""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from etrakit_client import ETrakit, PORTALS

def page_info(html):
    m = re.search(r"page (\d+) of (\d+)", html)
    return (int(m.group(1)), int(m.group(2))) if m else None

key = sys.argv[1]; queries = json.loads(sys.argv[2])
c = ETrakit(PORTALS[key]); c.open(); out = []
for by, op, val in queries:
    c.search(by, op, val)
    _, rows = c.grid(); pi = page_info(c.html)
    pages = pi[1] if pi else (1 if rows else 0)
    rec = {"by": by, "op": op, "value": val, "pages": pages, "rows_p1": len(rows), "seconds": c.log[-1]["seconds"],
           "at_cap_suspect": pages >= 5, "sample": rows[:3]}
    out.append(rec); print(json.dumps(rec)[:400], flush=True)
json.dump({"portal": key, "queries": out, "requests": c.log}, open(os.path.join(os.path.dirname(__file__), "..", "captures", f"history_{key}_{len(out)}q.json"), "w"), indent=1)
