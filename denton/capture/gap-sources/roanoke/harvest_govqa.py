"""Roanoke (DCAD C17): anonymous GovQA public records library ("Frequently Requested Records" / BusinessDirectory).

The City posts monthly permit lists (generated from its permitting system) as files on
https://roanoketx.govqa.us/WEBAPP/_rs/BusinessDirectory.aspx . Each category page lists "<period>" + a
"Click here to access this record" DownloadFile link. No login, no CAPTCHA (the request form is not used).

usage: python3 -I harvest_govqa.py      (stdlib only; one request at a time, >=1.5 s apart via fetchlib)
"""
import html
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import fetchlib as F  # noqa: E402

BASE = "https://roanoketx.govqa.us/WEBAPP/_rs/"
CATS = {3: "Residential Construction", 6: "Commercial Permits", 2: "MEP Permits", 7: "Swimming Pool Permits",
        4: "Demolition Permits", 8: "Certificate of Occupancy"}
RAW = os.path.join(HERE, "raw", "govqa")
ROW = re.compile(r'section_row qac_text">([^<]+)(?:<div class="qac_link"><a\s+href="(DownloadFile\.aspx\?[^"]+)")?')


def main():
    os.makedirs(RAW, exist_ok=True)
    index = []
    for did, name in CATS.items():
        url = BASE + "BusinessDisplay.aspx?sSessionID=&did=%d&cat=0" % did
        m, b = F.save(RAW, url, "category_did%d.html" % did)
        s = b.decode("utf-8", "replace")
        for label, href in ROW.findall(s):
            label = html.unescape(label).strip()
            row = {"did": did, "category": name, "label": label, "pageUrl": url, "pageSha256": m["sha256"]}
            if href:
                href = html.unescape(href)
                aid = re.search(r"aid=(\d+)", href).group(1)
                fid = re.search(r"fid=(\d+)", href).group(1)
                durl = BASE + href
                fname = "did%d_aid%s_fid%s.pdf" % (did, aid, fid)
                if not os.path.exists(os.path.join(RAW, fname)):
                    dm, _ = F.save(RAW, durl, fname, extra={"did": did, "category": name, "label": label})
                    row.update(file=fname, downloadUrl=durl, sha256=dm["sha256"], fetchedAt=dm["fetchedAt"],
                               status=dm["status"], contentType=dm["contentType"])
                else:
                    row.update(file=fname, downloadUrl=durl)
            index.append(row)
            print(json.dumps(row)[:200], flush=True)
    with open(os.path.join(RAW, "index.jsonl"), "w") as f:
        for r in index:
            f.write(json.dumps(r) + "\n")


if __name__ == "__main__":
    main()
