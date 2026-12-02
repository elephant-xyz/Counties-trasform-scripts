import sys, xlrd
b = xlrd.open_workbook(sys.argv[1], on_demand=True)
for s in b.sheets():
    if 'TOTAL' not in s.name.upper(): continue
    hdr = None
    for i in range(s.nrows):
        r = [str(c).strip() for c in s.row_values(i)]
        if r[0].upper().startswith('JURISDICTION') and hdr is None: hdr = r
        if 'WAKE FOREST' in r[0].upper() or (i < 8 and any('YEAR' in x for x in r)):
            print(s.name, '|', ' | '.join(r[:12]))
    if hdr and s.name.startswith('2003'): print('HDR', hdr[:12])
