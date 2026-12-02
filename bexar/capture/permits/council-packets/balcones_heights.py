"""Balcones Heights council packets: fetch with receipts, parse inspection logs and fee reports, parse
monthly permit reports, and the full gap re-run.
usage: balcones_heights.py <subcommand> <args>"""
import sys


# ---- fetch: was fetch.py
def cmd_fetch():
    """Fetch URLs with receipts. Usage: balcones_heights.py fetch <urls.txt> <outdir> [workers=2] [delay=1.0]
Writes <outdir>/receipts.jsonl: url, fetched_at_utc, status, bytes, sha256, file, content_type."""
    import sys, os, json, hashlib, time, re, threading, datetime, urllib.parse
    from concurrent.futures import ThreadPoolExecutor
    import requests

    UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
    urls_file, outdir = sys.argv[1], sys.argv[2]
    workers = int(sys.argv[3]) if len(sys.argv) > 3 else 2
    delay = float(sys.argv[4]) if len(sys.argv) > 4 else 1.0
    os.makedirs(outdir, exist_ok=True)
    rec_path = os.path.join(outdir, "receipts.jsonl")
    done = set()
    if os.path.exists(rec_path):
        for l in open(rec_path):
            r = json.loads(l)
            if r["status"] == 200:
                done.add(r["url"])
    lock = threading.Lock()


    def fname(u):
        h = hashlib.sha1(u.encode()).hexdigest()[:10]
        base = urllib.parse.unquote(urllib.parse.urlparse(u).path.rsplit("/", 1)[-1]) or "index"
        base = re.sub(r"[^A-Za-z0-9._-]+", "_", base)[-80:]
        return f"{h}_{base}"


    def get(u):
        if u in done:
            return
        s = requests.Session()
        s.headers["User-Agent"] = UA
        for attempt in range(4):
            try:
                r = s.get(u, timeout=120)
                status, body, ct = r.status_code, r.content, r.headers.get("content-type", "")
            except Exception as e:
                status, body, ct = 0, b"", str(e)[:200]
            if status in (429, 500, 502, 503, 504, 0):
                time.sleep(5 * (attempt + 1))
                continue
            break
        f = fname(u)
        if status == 200:
            open(os.path.join(outdir, f), "wb").write(body)
        rec = dict(url=u, fetched_at_utc=datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ"),
                   status=status, bytes=len(body), sha256=hashlib.sha256(body).hexdigest(),
                   file=f if status == 200 else None, content_type=ct)
        with lock:
            open(rec_path, "a").write(json.dumps(rec) + "\n")
        print(status, len(body), u[-90:], flush=True)
        time.sleep(delay)


    urls = [l.strip() for l in open(urls_file) if l.strip()]
    with ThreadPoolExecutor(workers) as ex:
        list(ex.map(get, urls))


# ---- parse: was bh_parse.py
def cmd_parse():
    """Parse Balcones Heights council packets: building inspection logs (permit # -> address) and
permit fee reports (permit # -> date/type/valuation). Writes raw/bh/parsed_inspections.jsonl,
raw/bh/parsed_fees.jsonl."""
    import json, os, re, subprocess, glob, sys

    ROOT = sys.argv[1]  # .../raw/bh
    rec = {json.loads(l)["file"]: json.loads(l) for l in open(f"{ROOT}/packets/receipts.jsonl")}

    DATE = r"(\d{1,2}/\d{1,2}/\d{2,4})"
    insp_line = re.compile(r"^\s*" + DATE + r"\s+(\d{3,5})\s{2,}(.*)$")
    fee_line = re.compile(r"^ *" + DATE + r" +(\d{3,5}) +(\S+(?: \S+)*?) +([\d,]+\.\d\d) +\$[\d,]+\.\d\d +" + DATE)
    pay_line = re.compile(r"^ {0,12}(\d{3,5}) +(\S+(?: \S+)*) {2,}(\S+(?: \S+)*) {2,}(\S+(?: \S+)*) +" + DATE + r" +\d{6,}")
    addr_start = re.compile(r"^\d{2,5}[A-Z]?\s+[A-Za-z0-9]")


    def pages_of(pdf, embedded=None):
        cache = pdf + ".layout.txt"
        if not os.path.exists(cache):
            subprocess.run(["pdftotext", "-layout", pdf, cache], capture_output=True)
        return open(cache, errors="ignore").read().split("\f")


    def docs():
        for f in sorted(glob.glob(f"{ROOT}/packets/*.pdf")):
            b = os.path.basename(f)
            r = rec[b]
            emb = sorted(glob.glob(f"{ROOT}/portfolio/{b[:-4]}/*.pdf"))
            if emb:
                for e in emb:
                    yield r, os.path.basename(e), e
            else:
                yield r, None, f


    rec_line = re.compile(r"^ *" + DATE + r" +(\d{3,5}) ")


    def monthly(lines, r, emb, pno, out):
        """'Monthly Permit Report' tables (2021-2025): date, permit #, type, name, address, valuation."""
        cols, cur = None, None
        for ln in lines + [""]:
            if "Permit Type" in ln and "Address" in ln and "Valuation" in ln and "Name" in ln:
                cols = dict(type=ln.index("Permit Type"), name=ln.index("Name"), addr=ln.index("Address"),
                            val=ln.index("Valuation"))
                continue
            if "Type of" in ln and ln.count("Project/Busi") == 2 and "Job" in ln:  # iWorQ era
                first = ln.index("Project/Busi")
                cols = dict(type=ln.index("Type of"), name=first, addr=ln.index("Project/Busi", first + 1) + 1,
                            val=ln.index("Job") - 4)
                continue
            if cols is None:
                continue
            m = rec_line.match(ln)
            if m or not ln.strip():
                if cur:
                    cur["address_text"] = " ".join(cur.pop("_a")).strip()
                    cur["permit_type"] = " ".join(cur.pop("_t")).strip()
                    out.append(cur)
                    cur = None
            if m:
                cur = dict(packet_url=r["url"], packet_file=r["file"], embedded=emb, page=pno,
                           permit_date=m.group(1), permit_no=m.group(2), _a=[], _t=[],
                           valuation=ln[cols["val"] - 2:].split()[0] if ln[cols["val"] - 2:].split() else None,
                           row_text=ln.strip())
            if cur is not None and ln.strip():
                cur["_a"].append(ln[cols["addr"] - 1:cols["val"] - 3].strip())
                cur["_t"].append(ln[cols["type"] - 1:cols["name"] - 1].strip())


    insp, fees, monthly_rows = [], [], []
    for r, emb, path in docs():
        for pno, page in enumerate(pages_of(path), 1):
            lines = page.split("\n")
            if "Valuation" in page and "Address" in page:
                monthly(lines, r, emb, pno, monthly_rows)
            addr_col = None
            prev = []  # right-column lines since last record
            for ln in lines:
                if re.search(r"PERMIT\s*#", ln) and "ADDRESS" in ln:
                    addr_col = ln.index("ADDRESS") - 6
                    prev = []
                    continue
                # 2025-26 Cloudpermit "Permit Inspection Report": Permit Date | Permit # | Inspection Type | Project/Resident/Business Address
                if "Permit #" in ln and "Inspection Type" in ln and "Project/Resident" in ln:
                    addr_col = ln.index("Project/Resident") - 2
                    prev = []
                    continue
                if re.match(r"^\s*Permit Report\s*$", ln):  # a Cloudpermit permit table follows: not inspection rows
                    addr_col = None
                if addr_col is not None:
                    m = insp_line.match(ln)
                    left, right = ln[:addr_col], ln[addr_col:].strip()
                    if m and len(m.group(0)) > 0:
                        # address: same line if it starts with a number, else nearest preceding right-col line
                        cands = [right] + prev[::-1]
                        addr = next((c for c in cands if addr_start.match(c)), None)
                        insp.append(dict(packet_url=r["url"], packet_file=r["file"], embedded=emb, page=pno,
                                         inspection_date=m.group(1), permit_no=m.group(2),
                                         inspection_type=left[m.end(2):].strip() if len(left) > m.end(2) else m.group(3)[:40].strip(),
                                         address_text=addr, row_text=ln.strip()))
                        prev = []
                    else:
                        if right:
                            prev.append(right)
                        if re.search(r"^\s*\d+\s+Inspections\s*$", ln) or "Payment Report" in ln or "Permit Fee Report" in ln:
                            addr_col = None
                m = fee_line.match(ln)
                if m:
                    fees.append(dict(packet_url=r["url"], packet_file=r["file"], embedded=emb, page=pno,
                                     permit_date=m.group(1), permit_no=m.group(2), permit_type=m.group(3).strip(),
                                     valuation=m.group(4), row_text=ln.strip()))
                    continue
                m = pay_line.match(ln) if len(ln) < 250 and re.search(r"\d{6,}", ln) else None
                if m:
                    fees.append(dict(packet_url=r["url"], packet_file=r["file"], embedded=emb, page=pno,
                                     permit_date=None, payment_date=m.group(5), permit_no=m.group(1),
                                     permit_type=m.group(2).strip(), business_type=m.group(3).strip(),
                                     name=m.group(4).strip(), row_text=ln.strip()))

    with open(f"{ROOT}/parsed_inspections.jsonl", "w") as f:
        for x in insp:
            f.write(json.dumps(x) + "\n")
    with open(f"{ROOT}/parsed_fees.jsonl", "w") as f:
        for x in fees:
            f.write(json.dumps(x) + "\n")
    with open(f"{ROOT}/parsed_monthly.jsonl", "w") as f:
        for x in monthly_rows:
            f.write(json.dumps(x) + "\n")
    print("monthly", len(monthly_rows), "inspections", len(insp), "with addr", sum(1 for x in insp if x["address_text"]),
          "permits", len({x["permit_no"] for x in insp}), "fees", len(fees))


# ---- monthly: was bh_monthly.py
def cmd_monthly():
    """Parse Balcones Heights 'Monthly Permit Report' tables with word x-positions (pdfplumber).
Writes raw/bh/parsed_monthly.jsonl: permit_date, permit_no, permit_type, name, address_text, valuation."""
    import json, os, re, glob, sys
    import pdfplumber

    ROOT = sys.argv[1]
    rec = {json.loads(l)["file"]: json.loads(l) for l in open(f"{ROOT}/packets/receipts.jsonl")}
    DATE = re.compile(r"^\d{1,2}/\d{1,2}/\d{4}$")


    def docs():
        for f in sorted(glob.glob(f"{ROOT}/packets/*.pdf")):
            b = os.path.basename(f)
            emb = sorted(glob.glob(f"{ROOT}/portfolio/{b[:-4]}/*.pdf"))
            for e in (emb or [f]):
                yield rec[b], (os.path.basename(e) if emb else None), e


    def cand_pages(path):
        txt = open(path + ".layout.txt", errors="ignore").read().split("\f")
        # 2025-26 Cloudpermit "Permit Report" pages print "Permit / Date / #" over two header lines.
        return [i for i, p in enumerate(txt) if "Valuation" in p and ("Address" in p)
                and (re.search(r"Permit\s+(#|Date)", p) or re.search(r"^\s*Permit Report\s*$", p, re.M))]


    out = []
    for r, emb, path in docs():
        if not os.path.exists(path + ".layout.txt"):
            continue
        pages = cand_pages(path)
        if not pages:
            continue
        with pdfplumber.open(path) as pdf:
            cols = None
            for i in pages:
                words = pdf.pages[i].extract_words(keep_blank_chars=False, use_text_flow=False, x_tolerance=1.5)
                lines = {}
                for w in words:
                    lines.setdefault(round(w["top"] / 3), []).append(w)
                rows = [sorted(v, key=lambda w: w["x0"]) for k, v in sorted(lines.items())]
                cur = None
                for ws in rows:
                    texts = [w["text"] for w in ws]
                    line = " ".join(texts)
                    if ("Job" in texts or "Valuation" in texts) and ("Address" in line or "Project/Busi" in line or "Project/Res" in line):
                        pb = [w for w in ws if w["text"].startswith(("Project/Busi", "Project/Res"))]  # Cloudpermit: Project/Resident/Business
                        val = next((w for w in ws if w["text"] in ("Job", "Valuation")), None)
                        typ = next((w for w in ws if w["text"] in ("Type", "Permit") and w["x0"] > 60), None)
                        if len(pb) >= 2 and val:
                            cols = dict(type=pb[0]["x0"] - 80, name=pb[0]["x0"] - 2, addr=pb[1]["x0"] - 2, val=val["x0"] - 25)
                            tw = next((w for w in ws if w["text"] == "Type"), None)
                            if tw:
                                cols["type"] = tw["x0"] - 2
                        continue
                    if cols is None:
                        continue
                    if DATE.match(texts[0]) and len(texts) > 1 and re.fullmatch(r"\d{3,5}", texts[1]):
                        if cur:
                            out.append(cur)
                        cur = dict(packet_url=r["url"], packet_file=r["file"], embedded=emb, page=i + 1,
                                   permit_date=texts[0], permit_no=texts[1], _t=[], _n=[], _a=[], _v=[],
                                   row_text=line)
                        ws = ws[2:]
                    elif cur is None:
                        continue
                    if re.search(r"^\$[\d,.]+$|Total|Page:", line):
                        if cur:
                            out.append(cur)
                            cur = None
                        continue
                    for w in ws:
                        x = w["x0"]
                        k = "_v" if x >= cols["val"] else "_a" if x >= cols["addr"] else "_n" if x >= cols["name"] else "_t"
                        cur[k].append(w["text"])
                if cur:
                    out.append(cur)

    for o in out:
        o["permit_type"] = " ".join(o.pop("_t"))
        o["name"] = " ".join(o.pop("_n"))
        o["address_text"] = " ".join(o.pop("_a"))
        nm = o["name"].split()
        if nm and re.fullmatch(r"\d{2,5}", nm[-1]) and not re.match(r"\d", o["address_text"]):
            o["address_text"] = nm[-1] + " " + o["address_text"]
            o["name"] = " ".join(nm[:-1])
        v = o.pop("_v")
        o["valuation"] = v[0] if v else None
    with open(f"{ROOT}/parsed_monthly.jsonl", "w") as f:
        for o in out:
            f.write(json.dumps(o) + "\n")
    print("monthly rows", len(out))


# ---- run-all: was run_all.sh
def cmd_run_all():
    """run-all [<work dir>]: Balcones Heights gap re-run (2026-12-01) over all 134 packets.
    <work dir> (default: the current directory) holds raw/bh/ and staged/. Steps: parse, append the two image-only
    inspection-log pages (Feb 2017 p151, May 2017 p101), which OCR cannot read, transcribed from the page images
    into raw/bh/transcribed_inspections.tsv (transcribed=true), monthly, then the transform's bh-stage.
    Run it with the Python that has pdfplumber (it was $BEXAR_DATA_DIR/pdfenv/bin/python)."""
    import csv, json, os, subprocess
    B = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "."); R = f"{B}/raw/bh"
    os.chdir("/tmp")
    _call("parse", R)
    rec = {json.loads(l)["file"]: json.loads(l) for l in open(f"{R}/packets/receipts.jsonl")}
    with open(f"{R}/parsed_inspections.jsonl", "a") as f:
        for t in csv.DictReader(open(f"{R}/transcribed_inspections.tsv"), delimiter="\t"):
            f.write(json.dumps(dict(packet_url=rec[t["packet_file"]]["url"], packet_file=t["packet_file"], embedded=None,
                                    page=int(t["page"]), inspection_date=t["inspection_date"], permit_no=t["permit_no"],
                                    inspection_type=t["inspection_type"], address_text=t["address_text"], transcribed=True,
                                    row_text=" | ".join((t["inspection_date"], t["permit_no"], t["inspection_type"], t["address_text"])))) + "\n")
    _call("monthly", R)
    stage = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "..", "transform", "permits", "council-packets",
                         "council_packets.py")
    subprocess.run([sys.executable, "-I", stage, "bh-stage", R, f"{B}/staged/bh_v3.jsonl"], check=True)


COMMANDS = {
    'fetch': cmd_fetch,
    'parse': cmd_parse,
    'monthly': cmd_monthly,
    'run-all': cmd_run_all,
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
