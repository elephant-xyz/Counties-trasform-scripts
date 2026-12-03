"""Test DCAD sample permit numbers against an eTRAKiT portal (concurrency 1, >=1.2 s gap).

usage: python3 probe_coverage.py <portal_key> <DCAD issuer code> [max_details]
writes ../captures/coverage_<portal_key>.json and raw detail HTML for the first few hits.
"""
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from etrakit_client import ETrakit, PORTALS, clean  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
SAMPLES = os.path.join(HERE, "..", "..", "dcad-samples-by-issuer.json")
CAP = os.path.join(HERE, "..", "captures")

LABELS = ["Type", "Subtype", "Short Description", "Description", "Status", "Applied Date", "Approved Date",
          "Issued Date", "Finaled Date", "Expiration Date", "Address", "City/State/Zip", "Parcel ID",
          "Subdivision", "Lot", "Block", "Valuation", "Job Value", "Contractor", "Square Feet"]


def parse_detail(text):
    out = {}
    keys = "|".join(re.escape(k) for k in LABELS)
    for m in re.finditer(r"(%s):\s*(.*?)(?=\s(?:%s):|\sLinked Activities|\sProperty Type|$)" % (keys, keys), text):
        out.setdefault(m.group(1), m.group(2).strip())
    return out


def main():
    key, issuer = sys.argv[1], sys.argv[2]
    max_details = int(sys.argv[3]) if len(sys.argv) > 3 else 18
    samples = json.load(open(SAMPLES))[issuer]["sample"]
    c = ETrakit(PORTALS[key])
    c.open()
    results = []
    for n, s in enumerate(samples):
        pn = s["permitNumber"]
        st, _ = c.search("Permit_Main.PERMIT_NO", "EQUALS", pn)
        heads, rows = c.grid()
        hit = [r for r in rows if isinstance(r, dict) and any(v == pn for v in r.values())]
        rec = {"permitNumber": pn, "dcad_pID": s["pID"], "dcad_issueDate": s["issueDate"],
               "dcad_type": s["permitType"], "dcad_builder": s["builder"], "http": st,
               "found": bool(hit), "rows": len(rows), "list_row": hit[0] if hit else None}
        if hit and n < max_details:
            idx = rows.index(hit[0])
            st2, body = c.row_click(idx)
            tabs = re.findall(r'<span class="rtsTxt">([^<]*)</span>', body)
            text = c.detail_text()
            rec["detail_tabs"] = tabs
            rec["detail"] = parse_detail(text)
            rec["detail_text"] = text[:3000]
            with open(os.path.join(CAP, f"{key}_detail_{re.sub('[^A-Za-z0-9-]', '_', pn)}.html"), "w") as f:
                f.write(body)
        results.append(rec)
        print(json.dumps({k: rec.get(k) for k in ("permitNumber", "found", "dcad_issueDate")}), flush=True)
    out = {"portal": key, "url": PORTALS[key], "issuer": issuer, "observedAt": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
           "list_columns": heads if results else [], "results": results, "requests": c.log}
    json.dump(out, open(os.path.join(CAP, f"coverage_{key}.json"), "w"), indent=1)


if __name__ == "__main__":
    main()
