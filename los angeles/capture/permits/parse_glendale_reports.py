"""Glendale monthly permit PDFs (PERMIT CATALOG REPORT to Aug 2022, PERMITS ISSUED BY TYPE after) -> NDJSON, by column position.
Applicant, owner and staff names are never stored. usage: parse_glendale_reports.py <dir with manifest.json> <out.ndjson>"""
import collections, json, multiprocessing, os, re, sys
import pdfplumber
src, out = sys.argv[1:3]
D = re.compile(r"^\d{1,2}/\d{1,2}/\d{4}$"); tot = collections.Counter(); bad = []; pre = collections.Counter()
NO = re.compile(r"^[A-Z]{1,7}-?\d{6,7}(-\d{4})?\*?$")
BT = re.compile(r"^(?=.*\d)[A-Z][A-Z-]*\d{2,}[\d-]*\*?$")  # numbers such as BE-MFC-017432-2024, the last digits may wrap
def iso(s): m, d, y = s.split("/"); return f"{y}-{int(m):02d}-{int(d):02d}"
def col(ws, a, b): return " ".join(w["text"] for w in sorted(ws, key=lambda w: (round(w["top"] / 4), w["x0"])) if a <= w["x0"] < b)
def lines(ws):
    L = []
    for w in sorted(ws, key=lambda w: w["top"]):
        if L and abs(L[-1][0]["top"] - w["top"]) <= 3: L[-1].append(w)
        else: L.append([w])
    return [sorted(l, key=lambda w: w["x0"]) for l in L]
def dates(l, cols):
    r = {}
    for w in l:
        for k, (a, b) in cols.items():
            if D.match(w["text"]) and a <= w["x0"] < b: r[k] = iso(w["text"])
    return r
def load(e):
    with pdfplumber.open(os.path.join(src, e["file"])) as pdf:
        bytype = "ISSUED BY TYPE" in (pdf.pages[0].extract_text() or ""); L = []; grand = None
        for p in pdf.pages:
            for l in lines([{k: w[k] for k in ("text", "x0", "top")} for w in p.extract_words()]):
                t = " ".join(w["text"] for w in l)
                g = re.search(r"GRAND TOTAL OF PERMITS: *([\d,]+)", t)
                if g: grand = int(g[1].replace(",", ""))
                if re.match(r"^(Permit # |Application Date|Applied Online|Zone Sq|PERMITS ISSUED|FOR CITY|Permit Catalog|Date Date|Page \d)|- 633 East Broadway|GRAND TOTAL|Indicates active", t): continue
                L.append(l)
    return e, bytype, L, grand
def main():
  with open(out, "w") as o, multiprocessing.Pool(6) as pool:
    man = json.load(open(os.path.join(src, "manifest.json")))
    for e, bytype, L, grand in pool.imap(load, [e for e in man if e.get("isPdf")]):
        idx = [i for i, l in enumerate(L) if l[0]["x0"] < 35 and (BT if bytype else NO).match(l[0]["text"])]; n = 0
        for a, b in zip(idx, idx[1:] + [len(L)]):
            no = L[a][0]["text"].rstrip("*"); r = {"permitNumber": no, "report": "bytype" if bytype else "catalog"}
            if bytype:
                k = next((i for i in range(a + 1, min(b, a + 7)) if L[i][0]["x0"] < 125 and D.match(L[i][0]["text"])), None)
                if k is None: tot["no_date_line"] += 1; bad.append((e["file"][-40:], no)); continue
                head = [w for l in L[a:k] for w in l]
                no = (no + "".join(w["text"] for l in L[a + 1:k + 1] for w in l if w["x0"] < 60 and re.fullmatch(r"\d{1,3}\*?|\*", w["text"]))).replace("*", ""); r["permitNumber"] = no
                f = lambda x, y: " ".join(" ".join(w["text"] for w in l if x <= w["x0"] < y) for l in L[a:k]).split()
                r.update(permitType=" ".join(f(100, 194)), workclass=" ".join(f(194, 283)), status=" ".join(f(283, 350)), address=" ".join(f(350, 524)))
                ap = [w["text"] for w in head if w["x0"] > 675 and re.fullmatch(r"\d{10}", w["text"])]
                r.update(dates(L[k], {"applied": (100, 150), "issued": (190, 240), "finaled": (430, 480)}))
                desc = L[k + 1:b]
            else:
                r.update(dates(L[a], {"applied": (245, 300), "issued": (308, 370), "finaled": (378, 440)}))
                ap = []; on = False; desc = []
                for l in L[a + 1:b]:
                    t = " ".join(w["text"] for w in l)
                    m = re.match(r"^(LSO )?(Address|Location):", t)
                    if m: r["address"] = " ".join(w["text"] for w in l if 95 <= w["x0"] < 385); continue
                    if "APNs" in t: on = True; continue
                    if on: ap += [w["text"] for w in l if re.fullmatch(r"\d{10}", w["text"])]
                    elif l[0]["x0"] < 110 and not t.startswith("Owner") and not any("Owner:" in q["text"] for q in l): desc.append(l)
            if len(set(ap)) == 1: r["parcel"] = ap[0]
            elif ap: r["parcelsPrinted"] = len(set(ap)); tot["several_parcels"] += 1
            d = []
            for l in desc:
                t = " ".join(w["text"] for w in l)
                if bytype and not (t.startswith("Description:") or d): continue
                if bytype and (l[0]["x0"] < 100 ): break
                if re.match(r"^Owner:", t): break
                d.append(re.sub(r"^(Permit Desc:|Description:)\s*", "", t))
            if d: r["description"] = " ".join(d)[:400]
            r.update(sourceUrl=e["url"], originalUrl=e["originalUrl"]); o.write(json.dumps(r) + "\n"); n += 1
            tot["rows"] += 1; pre[re.match("[A-Z]+", no)[0]] += 1
            for k in ("applied", "issued", "finaled", "parcel", "address"): tot["has_" + k] += k in r
        tot["docs"] += 1
        if bytype: tot["grand_ok" if grand == n else "grand_differs"] += 1
        if (bytype and grand != n) or n < 50: bad.append((e["file"][-40:], f"rows {n} printed {grand}"))
  print(dict(tot)); print(pre.most_common(40))
  for b in bad[:40]: print(b)
if __name__ == "__main__": main()
