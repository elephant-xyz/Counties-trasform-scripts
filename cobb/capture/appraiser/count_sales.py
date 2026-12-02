# usage: python3 count_sales.py <out-dir>   (the recapture's out/<PARID>/ folders)
import gzip, json, os, re, sys
out = sys.argv[1]
for pid in sorted(os.listdir(out)):
    f = os.path.join(out, pid, "page.full.html.gz")
    if not os.path.exists(f):
        r = json.load(open(os.path.join(out, pid, "receipt.json")))
        print(pid, r["outcome"], r["title"][:60]); continue
    h = gzip.open(f, "rt", encoding="utf-8").read()
    m = re.search(r'<table[^>]*id="[^"]*gvwSales[^"]*".*?</table>', h, re.S)
    rows = len(re.findall(r"<tr", m.group(0))) - 1 if m else 0
    print(pid, "sale_rows=%d" % rows, "noData=%s" % ("No data available" in h))
