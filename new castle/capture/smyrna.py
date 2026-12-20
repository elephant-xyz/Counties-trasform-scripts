"""Smyrna, DE CivicGov 4.0: harvest the public permit list and every permit page, then parse them.
Adapted from bexar/capture/permits/lytle-civicgov/lytle.py. Differences: the list route is permits/index,
the request sends the Oracle runtime's own user agent, and a 401, 403, login or challenge page stops the run.
Contractor names are in the raw pages only; parse does not write them.

One request at a time, 1.5 s apart. Raw HTML under <dir>/raw/, one receipt per request in receipts.jsonl.
Resumable: a page already saved is not requested again.

usage: python3 -I smyrna.py harvest|parse <dir>"""
import hashlib, html, json, os, re, sys, time, urllib.error, urllib.request
from datetime import datetime, timezone

BASE = "https://www.civicgov4.com/de_smyrna/portal/index.php"
UA = "ElephantOraclePermitHarvester/1.0 (+https://elephant.xyz; public-records-research)"
STOP = re.compile(r"cf-chl|challenge-platform|g-recaptcha|hcaptcha|Attention Required|Just a moment\.\.\.", re.I)


def fetch(out, url, rel):
    path = os.path.join(out, "raw", rel)
    if os.path.exists(path):
        return open(path, encoding="utf-8", errors="replace").read()
    for attempt in range(4):
        time.sleep(1.5)
        ts = datetime.now(timezone.utc).isoformat()
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60)
            status, body, final, wait = r.status, r.read(), r.geturl(), None
        except urllib.error.HTTPError as e:
            status, body, final, wait = e.code, e.read(), e.geturl(), e.headers.get("Retry-After")
        except OSError as e:
            print("retry", url, e, flush=True)
            time.sleep(10 * (attempt + 1))
            continue
        text = body.decode("utf-8", errors="replace")
        with open(os.path.join(out, "receipts.jsonl"), "a") as f:
            f.write(json.dumps({"url": url, "method": "GET", "fetched_at": ts, "status": status, "bytes": len(body),
                                "sha256": hashlib.sha256(body).hexdigest(), "file": f"raw/{rel}"}) + "\n")
        if status in (401, 403) or "login" in final.lower() or STOP.search(text[:20000]):
            sys.exit(f"stopped: the source refused the request (HTTP {status}) at {final}")
        if status == 200:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            open(path, "wb").write(body)
            return text
        if status != 429 and status < 500:
            break
        time.sleep(max(int(wait) if (wait or "").isdigit() else 0, 30 * (attempt + 1)))
    sys.exit(f"gave up: {url}")


def harvest(out):
    page = lambda p: fetch(out, f"{BASE}?r=permits/index&Permits_page={p}", f"list/page-{p:04d}.html")
    first = page(1)
    total = int(re.search(r"of ([\d,]+) results", first).group(1).replace(",", ""))
    ids = {i for p in range(1, (total + 9) // 10 + 1) for i in re.findall(r"r=permits/view&(?:amp;)?id=(\d+)", page(p))}
    print("results", total, "ids", len(ids), flush=True)
    if len(ids) != total:
        sys.exit("stopped: the list does not hold every permit it reports")
    for i in sorted(ids, key=int):
        fetch(out, f"{BASE}?r=permits/view&id={i}", f"view/{int(i):06d}.html")
    print("DONE", len(ids))


def parse_page(text):
    """Every label and value of a permit page except the contractor."""
    rec = {}
    for label, val in re.findall(r"<b>\s*([^<:]+?)\s*:\s*</b>(.*?)</div>", text, flags=re.S):
        if "contractor" not in label.lower():
            rec[label] = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", val))).strip() or None
    return rec


def parse(out):
    views = os.path.join(out, "raw", "view")
    with open(os.path.join(out, "permits.ndjson"), "w") as f:
        for fn in sorted(os.listdir(views)):
            i = int(fn.split(".")[0])
            rec = parse_page(open(os.path.join(views, fn), encoding="utf-8", errors="replace").read())
            f.write(json.dumps({"id": i, "source_url": f"{BASE}?r=permits/view&id={i}", **rec}) + "\n")


if __name__ == "__main__":
    if len(sys.argv) != 3 or sys.argv[1] not in ("harvest", "parse"):
        sys.exit(__doc__)
    {"harvest": harvest, "parse": parse}[sys.argv[1]](sys.argv[2])
