import sys, xlrd, re, json
b = xlrd.open_workbook(sys.argv[1], on_demand=True); out = {}
for s in b.sheets():
    m = re.match(r'(\d{2,4})\s*P', s.name)
    if not m or 'TOT' not in s.name.upper(): continue
    y = int(m.group(1)); y = y + 1900 if y < 100 else y
    rows = [[str(c).strip() for c in s.row_values(i)] for i in range(s.nrows)]
    hdr = [' / '.join(r[j] for r in rows[3:6] if j < len(r) and r[j]) for j in range(7)]
    wf = [r for r in rows if r[0].upper() == 'WAKE FOREST']
    if len(wf) >= 2: out[y] = dict(zip(hdr[1:7], wf[1][1:7]))
print(json.dumps(out, indent=0))
