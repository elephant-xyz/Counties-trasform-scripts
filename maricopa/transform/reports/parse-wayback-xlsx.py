#!/usr/bin/env python3
# Parse Internet Archive copies of city permit spreadsheets (source/<city>-wayback, manifest.json) into rows.ndjson.gz:
# every sheet whose header row has a permit-number column and an address column; one row per permit line, as
# {header: value} plus the receipt (wayback url, original url, sha256, sheet, report title). Non-permit workbooks
# (e.g. Avondale business-licence lists in the same document library) are counted and skipped.
# Usage: parse-wayback-xlsx.py <dir>   (run with the scratch venv: openpyxl, xlrd)
import sys, json, gzip, re, collections, datetime, io
import openpyxl, xlrd
D = sys.argv[1]
man = json.load(open(f'{D}/manifest.json'))
out = gzip.open(f'{D}/rows.ndjson.gz', 'wt'); st = collections.Counter()
def sheets(path):
    b = open(path, 'rb').read()
    if b[:2] == b'PK':
        wb = openpyxl.load_workbook(io.BytesIO(b), read_only=True, data_only=True)
        for ws in wb.worksheets: yield ws.title, [list(r) for r in ws.iter_rows(values_only=True)]
    elif b[:4] == b'\xd0\xcf\x11\xe0':
        wb = xlrd.open_workbook(file_contents=b)
        for ws in wb.sheets():
            rows = []
            for i in range(ws.nrows):
                r = []
                for j, c in enumerate(ws.row(i)):
                    v = c.value
                    if c.ctype == xlrd.XL_CELL_DATE:
                        try: v = datetime.datetime(*xlrd.xldate_as_tuple(v, wb.datemode))
                        except Exception: pass
                    r.append(v)
                rows.append(r)
            yield ws.name, rows
    else: raise ValueError('not a spreadsheet')
norm = lambda h: re.sub(r'\s+', ' ', str(h or '')).strip()
for m in man:
    if not m.get('present'): continue
    try: shs = list(sheets(f"{D}/{m['file']}"))
    except Exception as e: st['unreadable'] += 1; continue
    got = 0
    for name, rows in shs:
        hi = None
        for i, r in enumerate(rows[:15]):
            hs = [norm(x).lower() for x in r]
            if any(re.search(r'permit[ _]?(#|num|no)|project number', h) for h in hs) and any('address' in h for h in hs): hi = i; break
        if hi is None: continue
        title = ' '.join(norm(x) for x in (rows[0] if rows else []) if x)[:200]
        head = [norm(x) or f'col{j}' for j, x in enumerate(rows[hi])]
        group = None
        for r in rows[hi + 1:]:
            if not any(x not in (None, '') for x in r): continue
            filled = [x for x in r if x not in (None, '')]
            if len(filled) == 1 and isinstance(filled[0], str) and r[0] not in (None, ''): group = filled[0].strip(); continue  # section row (e.g. Surprise "CM POOL/SPA")
            o = {head[j]: (v.isoformat() if isinstance(v, (datetime.datetime, datetime.date)) else (v.strip() if isinstance(v, str) else v)) for j, v in enumerate(r) if j < len(head) and v not in (None, '')}
            pk = next((k for k in o if re.search(r'permit[ _]?(#|num|no)|project number', k.lower())), None)
            if not pk or not re.search(r'\d', str(o[pk])): continue
            o['_permit_number'] = re.sub(r'\.0$', '', str(o[pk]).strip()); o['_group'] = group; o['_sheet'] = name; o['_title'] = title
            o['_source_file'] = m['file']; o['_wayback_url'] = m['url']; o['_original_url'] = m['original_url']; o['_sha256'] = m['sha256']
            out.write(json.dumps(o, default=str) + '\n'); got += 1
    st['rows'] += got; st['permit_files' if got else 'non_permit_files'] += 1
out.close(); print(json.dumps(st))
