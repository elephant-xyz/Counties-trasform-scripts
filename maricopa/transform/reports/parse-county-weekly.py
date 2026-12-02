#!/usr/bin/env python3
# Parse Maricopa County Planning & Development "Weekly Permit Activity Report" files (tab-separated .txt 2009, .xls
# 2014-2016), Internet Archive copies in source/county-wayback (manifest.json), into rows.ndjson.gz ({header: value} +
# receipt). Usage: parse-county-weekly.py <dir>   (scratch venv: xlrd)
import sys, json, gzip, csv, io, collections, xlrd
D = sys.argv[1]; man = json.load(open(f'{D}/manifest.json'))
out = gzip.open(f'{D}/rows.ndjson.gz', 'wt'); st = collections.Counter()
for m in man:
    if not m.get('present'): continue
    b = open(f"{D}/{m['file']}", 'rb').read()
    if b[:4] == b'\xd0\xcf\x11\xe0':
        ws = xlrd.open_workbook(file_contents=b).sheets()[0]
        rows = [[str(v).strip() for v in ws.row_values(i)] for i in range(ws.nrows)]
    else: rows = [[v.strip() for v in r] for r in csv.reader(io.StringIO(b.decode('latin-1')), delimiter='\t')]
    hi = next((i for i, r in enumerate(rows[:10]) if 'TRACKING_NUMBER' in r), None)
    if hi is None: st['no_header'] += 1; continue
    head = rows[hi]
    for r in rows[hi + 1:]:
        o = {head[j]: v for j, v in enumerate(r) if j < len(head) and v}
        if not o.get('TRACKING_NUMBER'): continue
        o.update(_source_file=m['file'], _wayback_url=m['url'], _original_url=m['original_url'], _sha256=m['sha256'])
        out.write(json.dumps(o) + '\n'); st['rows'] += 1
out.close(); print(json.dumps(st))
