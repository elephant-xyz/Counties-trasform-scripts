#!/usr/bin/env python3
"""Bellflower monthly permit reports: public Laserfiche scans, one permit form per page.
  bellflower_reports.py download <dir>   one PDF per month through the portal's own print function, 2 s gap, resumable
  bellflower_reports.py parse <dir> <out.ndjson>   text recognition on this Mac. Only permit number, date, parcel, address and work description are stored"""
import datetime
import concurrent.futures, http.cookiejar, json, os, re, subprocess, sys, tempfile, time, urllib.request
B, R = "https://portal.laserfiche.com/Portal/", "r-ac13a437"; HERE = os.path.dirname(os.path.abspath(__file__))
def download(out):
    os.makedirs(out, exist_ok=True)
    O = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())); O.addheaders = [("User-Agent", "Mozilla/5.0")]
    def call(u, body=None):
        for n in range(5):
            try:
                r = O.open(urllib.request.Request(B + u, None if body is None else json.dumps(body).encode(), {"Content-Type": "application/json"}), timeout=300).read(); time.sleep(2); return r
            except urllib.error.HTTPError as e:
                if e.code in (401, 403): sys.exit(f"stopped: HTTP {e.code}")
            except OSError: pass
            time.sleep(20 * (n + 1))
        sys.exit("gave up on " + u)
    ls = lambda i: [x for x in json.loads(call("FolderListingService.aspx/GetFolderListing2", dict(repoName=R, folderId=i, getNewListing=True, start=0, end=500, sortColumn="", sortAscending=True)))["data"]["results"] if x]
    call(f"Browse.aspx?id=210791&repo={R}")
    for y in ls(210791):
        for d in ls(y["entryId"]) if y["type"] == 0 else []:
            i, f = d["entryId"], f"{out}/{y['name']}_{d['entryId']}"
            if d["type"] == 0: print("folder not read", d["name"]); continue
            if os.path.exists(f + ".pdf"): continue
            call(f"DocView.aspx?id={i}&repo={R}")
            n = json.loads(call("DocumentService.aspx/GetBasicDocumentInfo", {"repoName": R, "entryId": i}))["data"]["pageCount"]
            if not n: print("the city holds no pages for", d["name"], flush=True); continue
            t = call(f"GeneratePDF10.aspx?key={i}&PageRange=1-{n}&Watermark=0&repo={R}", {}).decode().split("\r\n")[0].strip()
            for _ in range(200):
                s = json.loads(call("DocumentService.aspx/PDFTransition", {"Key": t}))["data"]
                if s["finished"]: break
            if not s["success"]: print("failed", d["name"], s); continue
            pdf = call(f"PDF10/{t}/{i}")
            if pdf[:4] != b"%PDF": print("not a PDF", d["name"]); continue
            json.dump({"id": i, "name": d["name"], "year": y["name"], "pages": n, "url": f"{B}DocView.aspx?id={i}&repo={R}"}, open(f + ".json", "w"))
            open(f + ".tmp", "wb").write(pdf); os.rename(f + ".tmp", f + ".pdf"); print(time.strftime("%F %T"), d["name"], n, "pages", len(pdf), flush=True)
    open(out + "/DONE-list.json", "w").write("{}")
def ids(r, txt):
    m = re.search(r"\b([A-Z]{1,3})\s?-\s?(\d{1,2})\s?-\s?(\d\d)\s?-\s?(\d{5,6})(?!\d)", txt)
    if m and 80000 <= int(m[4]) < 130000: r["permitNumber"] = "-".join(m.groups())
    a = re.search(r"\b(\d{4})\s?-\s?(\d{3})\s?-\s?(\d{3})\b", txt)
    if a: r["parcel"] = "".join(a.groups())
def forms(pdf, meta):
    import pdfplumber
    rows = []
    with pdfplumber.open(pdf) as P, tempfile.TemporaryDirectory() as td:
        if not P.pages[0].images:   # the city kept only the text of this month: one form per "DESCRIPTION OF WORK"
            for t in "\n".join(p.extract_text() or "" for p in P.pages).split("DESCRIPTION OF WORK")[1:]:
                if len(set(re.findall(r"CP-\d{1,2}-\d\d-\d{5,6}", t))) != 1 or len(set(re.findall(r"\b\d{4}-\d{3}-\d{3}\b", t))) > 1: continue   # two forms ran together
                r = {"sourceUrl": meta["url"], "report": meta["name"], "textRecognition": True}; ids(r, t)
                s = re.search(r"^(\d{3,5} [A-Z][\w .#-]+?),? *Bel+f+lower", t, re.M | re.I)
                if s: r["address"] = s[1].strip()
                rows.append(r)
            return rows
        fs = []
        for k, p in enumerate(P.pages):
            im = p.to_image(resolution=200).original; f = f"{td}/{k:03d}.png"
            (im.rotate(90, expand=True) if im.height > im.width else im).convert("L").save(f); fs.append(f)
        pages = {f: [] for f in fs}
        for l in subprocess.run([HERE + "/ocr/ocr", *fs], capture_output=True, text=True, check=True).stdout.splitlines():
            f, y, x, x2, c, t = l.split("\t", 5); pages[f].append((float(y), float(x), float(x2), t))
        for k, f in enumerate(fs):
            w = pages[f]; foot = [y for y, _, _, t in w if re.match(r"Total Permit Fee|PERMIT NUMBER|DATE OF FINAL", t)]
            flip = bool(foot) and min(foot) < .5   # scanned upside down
            w = sorted((1 - y - .0125, 1 - x2, t) if flip else (y, x, t) for y, x, x2, t in w); r = {"page": k + 1, "sourceUrl": f"{meta['url']}&page={k+1}", "report": meta["name"], "textRecognition": True}
            def under(label, dy=.045, dx=.06, side=.03):
                for y, x, t in w:
                    if re.match(label, t, re.I):
                        c = sorted(((b - y, t2) for b, a, t2 in w if .004 < b - y < dy and -side < a - x < dx)); return [q for _, q in c]
                return []
            txt = "\n".join(t for *_, t in w)
            ids(r, txt)
            s = next((t for t in under(r"SITE ADDRESS") if re.match(r"\d+ ", t)), None)
            if s: r["address"] = re.split(r",? *(?:Bel+f+lower\b|CA ?9\d{4})", s, flags=re.I)[0].strip()
            d = next((m[0] for y, x, t in w if y > .8 and .18 < x < .34 and (m := re.match(r"\d{1,2}/\d{1,2}/20\d\d", t.strip()))), None)
            if not d and re.match(r"nov", meta["name"], re.I):   # "11/4/2024" is read as "114/2024" or "1V4/2024": the report names the month
                n = next((m for y, x, t in w if y > .8 and .18 < x < .34 and (m := re.match(r"1[1V/|lI]/?(\d{1,2})/(20\d\d)", t.strip()))), None)
                if n: d = f"11/{n[1]}/{n[2]}"
            if d: q = d.split("/"); r["issued"] = f"{q[2]}-{int(q[0]):02d}-{int(q[1]):02d}"
            top = [(y, x) for y, x, t in w if re.match(r"DESCRIPTION OF WORK", t, re.I)]; end = [y for y, x, t in w if re.match(r"OCCUPANCY GROUP", t, re.I)]
            if top and end: r["description"] = " ".join(t for y, x, t in sorted(w) if top[0][0] + .005 < y < min(end) - .003 and x < top[0][1] + .15)
            rows.append(r)
    return rows
def one(j):
    m = json.load(open(j)); f = j[:-5] + ".rows.json"
    if not os.path.exists(f): json.dump(forms(j[:-5] + ".pdf", m), open(f + ".tmp", "w")); os.rename(f + ".tmp", f)
    return json.load(open(f))
def parse(d, out):
    js = sorted(f"{d}/{f}" for f in os.listdir(d) if re.fullmatch(r"\d{4}_\d+\.json", f)); c = {}
    with concurrent.futures.ProcessPoolExecutor(3) as ex, open(out, "w") as o:
        for j, rows in zip(js, ex.map(one, js)):
            for r in rows:
                if "issued" in r:   # a misread date: not a real day, or not in the report's year
                    try: ok = datetime.date.fromisoformat(r["issued"]).year == int(json.load(open(j))["year"])
                    except ValueError: ok = False
                    if not ok: del r["issued"]
                o.write(json.dumps(r) + "\n"); c["pages"] = c.get("pages", 0) + 1
                for k in ("permitNumber", "parcel", "address", "issued", "description"): c[k] = c.get(k, 0) + (k in r)
            print(os.path.basename(j), len(rows), sum("permitNumber" in r for r in rows), flush=True)
    print(c)
if __name__ == "__main__": globals()[sys.argv[1]](*sys.argv[2:])
