"""Lytle, TX CivicGov 4.0: harvest the public permit list and pages, then parse them.
usage: lytle.py <subcommand> <args>"""
import sys


# ---- harvest: was harvest.py
def cmd_harvest():
    """Harvest Lytle, TX CivicGov 4.0 public permit list and permit pages.

One worker, 1-2 s pacing. Raw HTML saved under raw/, one receipt per request in receipts.jsonl.
Resumable: skips URLs whose raw file already exists with HTTP 200.
"""
    import hashlib, json, os, random, re, sys, time, urllib.request, urllib.error
    from datetime import datetime, timezone

    BASE = "https://www.civicgov4.com/tx_lytle/portal/index.php"
    OUT = sys.argv[1]
    RAW = os.path.join(OUT, "raw")
    os.makedirs(os.path.join(RAW, "list"), exist_ok=True)
    os.makedirs(os.path.join(RAW, "view"), exist_ok=True)
    UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    receipts = open(os.path.join(OUT, "receipts.jsonl"), "a")


    def fetch(url, path):
        if os.path.exists(path):
            return open(path, encoding="utf-8", errors="replace").read()
        for attempt in range(4):
            time.sleep(random.uniform(1.0, 2.0))
            ts = datetime.now(timezone.utc).isoformat()
            try:
                r = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60)
                status, body = r.status, r.read()
            except urllib.error.HTTPError as e:
                status, body = e.code, e.read()
            except Exception as e:  # network error: back off and retry
                print("ERR", url, e, flush=True)
                time.sleep(10 * (attempt + 1))
                continue
            receipts.write(json.dumps({"url": url, "method": "GET", "fetched_at": ts, "status": status,
                                       "bytes": len(body), "sha256": hashlib.sha256(body).hexdigest(),
                                       "file": os.path.relpath(path, OUT)}) + "\n")
            receipts.flush()
            if status == 429 or status >= 500:
                time.sleep(30 * (attempt + 1))
                continue
            text = body.decode("utf-8", errors="replace")
            if status == 200:
                open(path, "w", encoding="utf-8").write(text)
            return text
        return ""


    first = fetch(f"{BASE}?r=permits/admin&Permits_page=1", os.path.join(RAW, "list", "page-0001.html"))
    last = max(int(x) for x in re.findall(r"Permits_page=(\d+)", first))
    total = re.search(r"of (\d+) results", first).group(1)
    print("list pages", last, "results", total, flush=True)
    ids = []
    for p in range(1, last + 1):
        html = fetch(f"{BASE}?r=permits/admin&Permits_page={p}", os.path.join(RAW, "list", f"page-{p:04d}.html"))
        for i in re.findall(r"r=permits/view&amp;id=(\d+)", html):
            if i not in ids:
                ids.append(i)
    print("ids", len(ids), flush=True)
    for n, i in enumerate(ids, 1):
        fetch(f"{BASE}?r=permits/view&id={i}", os.path.join(RAW, "view", f"{int(i):06d}.html"))
        if n % 100 == 0:
            print("views", n, flush=True)
    print("DONE", len(ids), flush=True)


# ---- parse: was parse.py
def cmd_parse():
    """Parse harvested Lytle CivicGov pages into permits.csv (all) and the list rows into list.csv.

Usage: python3 -I lytle.py parse <data_dir>
"""
    import csv, html, json, os, re, sys

    D = sys.argv[1]
    BASE = "https://www.civicgov4.com/tx_lytle/portal/index.php"
    receipts = {}
    for line in open(os.path.join(D, "receipts.jsonl")):
        r = json.loads(line)
        if r["status"] == 200:
            receipts[r["file"]] = r

    FIELDS = ["Permit #", "Application #", "Status", "Parcel #", "Location", "Unit", "City", "State", "Zip",
              "Building", "Permit Type", "File Date", "Issued Date", "Expiration Date", "Renew Date",
              "Contractor Business Name"]

    rows = []
    for fn in sorted(os.listdir(os.path.join(D, "raw", "view"))):
        s = open(os.path.join(D, "raw", "view", fn), encoding="utf-8").read()
        rec = {"civicgov_id": int(fn.split(".")[0])}
        for label, val in re.findall(r"<b>\s*([^<:]+?)\s*:\s*</b>(.*?)</div>", s, flags=re.S):
            val = html.unescape(re.sub(r"<[^>]+>", " ", val))
            rec[label.strip()] = re.sub(r"\s+", " ", val).strip()
        rel = os.path.join("raw", "view", fn)
        rc = receipts.get(rel, {})
        rec["source_url"] = f"{BASE}?r=permits/view&id={rec['civicgov_id']}"
        rec["fetched_at"] = rc.get("fetched_at")
        rec["sha256"] = rc.get("sha256")
        rec["raw_file"] = rel
        rows.append(rec)

    extra = sorted({k for r in rows for k in r} - set(FIELDS) - {"civicgov_id", "source_url", "fetched_at", "sha256", "raw_file"})
    cols = ["civicgov_id"] + FIELDS + extra + ["source_url", "fetched_at", "sha256", "raw_file"]
    with open(os.path.join(D, "permits_all.csv"), "w", newline="") as f:
        w = csv.DictWriter(f, cols)
        w.writeheader()
        w.writerows(rows)
    print("parsed", len(rows), "extra labels", extra)


COMMANDS = {
    'harvest': cmd_harvest,
    'parse': cmd_parse,
}
HELP = {
}


def _call(name, *args):
    """Run subcommand <name> in this process with <args> as its command line."""
    saved = sys.argv
    sys.argv = [f"{saved[0]} {name}", *map(str, args)]
    try:
        COMMANDS[name]()
    finally:
        sys.argv = saved


def main():
    """Run one subcommand with the arguments the separate script took: <this file> <subcommand> <args...>."""
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip() + "\n\nsubcommands:", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        for n, f in COMMANDS.items():
            d = (HELP.get(n) or f.__doc__ or "").strip().splitlines()
            print(f"  {n:22s} {d[0] if d else ''}", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        sys.exit(0 if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help") else 2)
    name = sys.argv.pop(1)
    sys.argv[0] = f"{sys.argv[0]} {name}"
    COMMANDS[name]()


if __name__ == "__main__":
    main()
