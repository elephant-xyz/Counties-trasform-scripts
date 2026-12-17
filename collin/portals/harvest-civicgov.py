"""Harvest every permit from a CivicGov (CivicPlus Community Development 4.0) citizen portal.

The anonymous list `index.php?r=permits/index` pages through every permit (10 per page,
`Permits_page=N`) and links each to `index.php?r=permits/view&id=N`, whose detail table
carries permit #, application #, status, parcel #, location, city, zip, type, file/issued/
expiration/renew dates and contractor business name. No sign-in is used.

Writes (outside Git) to run/data/permits-portals/<city>/:
  raw/list-<page>.html, raw/view-<id>.html   raw responses
  permits.jsonl                               one extracted permit per line
  harvest.json                                summary (portal total vs collected)
(No journal.jsonl: the linker treats journal.jsonl as a MyGov journal.)

Usage: python3 -I portals/harvest-civicgov.py <city> <portal_base> [delay]
  e.g. python3 -I portals/harvest-civicgov.py weston https://www.civicgov4.com/tx_weston/portal
"""
import datetime, hashlib, html, json, os, re, sys, time, urllib.request

city, base = sys.argv[1], sys.argv[2].rstrip("/")
delay = float(sys.argv[3]) if len(sys.argv) > 3 else 1.5
out = os.path.join(os.path.dirname(__file__), "..", "run", "data", "permits-portals", city)
os.makedirs(os.path.join(out, "raw"), exist_ok=True)
UA = {"User-Agent": "Mozilla/5.0 (public-records research)"}


def get(url, name):
    for attempt in range(4):
        try:
            body = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()
            break
        except Exception:
            if attempt == 3:
                raise
            time.sleep(10 * (attempt + 1))
    open(os.path.join(out, "raw", name), "wb").write(body)
    time.sleep(delay)
    return body.decode("utf-8", "replace")


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


ids, total, page = [], None, 1
while True:
    t = get(f"{base}/index.php?r=permits/index&Permits_page={page}", f"list-{page}.html")
    m = re.search(r"Displaying\s+([\d,]+)-([\d,]+)\s+of\s+([\d,]+)\s+result", t)
    if total is None and m:
        total = int(m.group(3).replace(",", ""))
    new = [int(i) for i in re.findall(r"r=permits/view&(?:amp;)?id=(\d+)", t) if int(i) not in ids]
    ids += list(dict.fromkeys(new))
    if not new or (m and int(m.group(2).replace(",", "")) >= total):
        break
    page += 1

permits = []
for pid in ids:
    url = f"{base}/index.php?r=permits/view&id={pid}"
    t = get(url, f"view-{pid}.html")
    rec = {}
    for k, v in re.findall(r"<th[^>]*>(.*?)</th>\s*<td[^>]*>(.*?)</td>", t, re.S):
        rec[text(k).rstrip(":").strip()] = text(v) or None
    if not rec:  # fall back to label/value pairs in any markup
        for k, v in re.findall(r"<(?:b|strong|label)[^>]*>\s*([^<:]+):\s*</(?:b|strong|label)>\s*(.*?)<(?:br|/div|/p|/td)", t, re.S):
            rec[text(k)] = text(v) or None
    rec.update({"portal_id": pid, "source_url": url,
                "raw_sha256": hashlib.sha256(open(os.path.join(out, "raw", f"view-{pid}.html"), "rb").read()).hexdigest()})
    permits.append(rec)

with open(os.path.join(out, "permits.jsonl"), "w") as f:
    for r in permits:
        f.write(json.dumps(r, sort_keys=True) + "\n")
summary = {"city": city, "portal": base, "portal_total": total, "list_pages": page, "collected": len(permits),
           "complete": total == len(permits), "finished_at": datetime.datetime.utcnow().isoformat() + "Z"}
json.dump(summary, open(os.path.join(out, "harvest.json"), "w"), indent=1)
print(json.dumps(summary))
