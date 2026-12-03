"""List a MyGov tenant's public pre-generated reports and (optionally) fetch one.

Usage:
  python3 -I probe_reports.py <slug>                       # list templates, HEAD each download
  python3 -I probe_reports.py <slug> <module> <id> <dest>  # fetch one report file to <dest>

Reports are static snapshots regenerated on a schedule ("Last generated on ..."), each with a
fixed window chosen by the city (e.g. Little Elm id 15 = permits issued this calendar year,
despite the "Within One Month" title). Columns seen in Little Elm id 15 (xlsx):
Template name, Permit Number, Permit Description, Project Address, Status (Project),
Credential Contacts ("<person> <company> (<role>)", comma-separated), Permit Issued Date,
Project Fees Charged, Project Valuation, Project Square Feet, Contractor Contact/Email/Name/Phone,
Total Square Footage, Property ID (= DCAD pID), Subdivision, Place name.
"""
import re
import sys
import os

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mygov_client import MyGov, BASE, UA  # noqa: E402
import urllib.request  # noqa: E402


def list_reports(slug):
    c = MyGov(slug)
    h = c.page("templates?module=reports")
    names = re.findall(r'data-name="([^"]+)"\s+data-module="reports"', h)
    gens = re.findall(r"Last generated on ([^<]+)<", h)
    dls = re.findall(r"downloadReport\?moduleName=(\w+)&(?:amp;)?id=(\d+)", h)
    out = []
    for name, gen, (mod, rid) in zip(names, gens, dls):
        c._wait()
        req = urllib.request.Request(f"{BASE}/{slug}/downloadReport?moduleName={mod}&id={rid}",
                                     method="HEAD", headers={"User-Agent": UA})
        with c.opener.open(req, timeout=30) as r:
            c._last = __import__("time").time()
            out.append({"name": name, "generated": gen.strip(), "module": mod, "id": int(rid),
                        "content_type": r.headers.get("content-type", "").split(";")[0],
                        "filename": (re.search(r'filename="([^"]+)"', r.headers.get("content-disposition", "")) or [None, None])[1],
                        "bytes": int(r.headers.get("content-length") or 0)})
    return out


if __name__ == "__main__":
    import json
    if len(sys.argv) == 2:
        print(json.dumps(list_reports(sys.argv[1]), indent=1))
    elif len(sys.argv) == 5:
        slug, mod, rid, dest = sys.argv[1:]
        c = MyGov(slug)
        raw = c._req(f"/{slug}/downloadReport?moduleName={mod}&id={rid}", label="report")
        open(dest, "wb").write(raw)
        print(dest, len(raw))
    else:
        print(__doc__)
