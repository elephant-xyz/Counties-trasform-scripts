"""Aubrey (DCAD C01): anonymous GovQA records library, category "Building Permit Monthly List" (did=2).
https://aubreytx.govqa.us/WEBAPP/_rs/BusinessDisplay.aspx?sSessionID=&did=2&cat=0 -> DownloadFile links.
No login, no CAPTCHA (request form not used). usage: python3 -I harvest_govqa.py"""
import html, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import fetchlib as F  # noqa: E402
BASE = "https://aubreytx.govqa.us/WEBAPP/_rs/"
RAW = os.path.join(HERE, "raw", "govqa")
ROW = re.compile(r'section_row qac_label">([^<]+)</div><div class="section_row qac_text">([^<]+)<div class="qac_link"><a\s+href="(DownloadFile\.aspx\?[^"]+)"')
url = BASE + "BusinessDisplay.aspx?sSessionID=&did=2&cat=0"
m, b = F.save(RAW, url, "category_did2.html")
idx = []
for period, label, href in ROW.findall(b.decode("utf-8", "replace")):
    href = html.unescape(href)
    aid, fid = re.search(r"aid=(\d+)", href).group(1), re.search(r"fid=(\d+)", href).group(1)
    dm, body = F.save(RAW, BASE + href, "aid%s_fid%s.bin" % (aid, fid), extra={"period": period.strip(), "label": label.strip()})
    idx.append({"period": period.strip(), "label": label.strip(), "file": dm["file"], "downloadUrl": dm["url"],
                "sha256": dm["sha256"], "fetchedAt": dm["fetchedAt"], "contentType": dm["contentType"],
                "status": dm["status"], "pageUrl": url, "pageSha256": m["sha256"], "magic": body[:8].hex()})
    print(idx[-1]["period"], dm["status"], dm["bytes"], dm["contentType"], flush=True)
with open(os.path.join(RAW, "index.jsonl"), "w") as f:
    for r in idx:
        f.write(json.dumps(r) + "\n")
