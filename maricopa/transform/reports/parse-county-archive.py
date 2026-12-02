# Parse Maricopa County P&D weekly/yearly permit report XLS files (live county archive, AMID=128) listed in manifest.ndjson
# -> <dir>/rows.ndjson.gz (one row per sheet row, header: value, plus receipt fields) and an eval record file.
import sys
sys.modules['numpy'] = None
import json, gzip, re, datetime, collections, xlrd, openpyxl
D, EV = sys.argv[1], sys.argv[2]
out = gzip.open(f'{D}/rows.ndjson.gz', 'wt'); ev = gzip.open(EV, 'wt'); st = collections.Counter(); seen = set()
def norm(h): return re.sub(r'[^A-Z0-9]+', '_', str(h).upper()).strip('_')
def day(v):
    if isinstance(v, str) and re.match(r'^\d{4}-\d{2}-\d{2}', v): return v[:10]
    try: return (datetime.date(1899, 12, 30) + datetime.timedelta(days=float(v))).isoformat()
    except Exception: return str(v) or None
for l in open(f'{D}/manifest.ndjson'):
    m = json.loads(l)
    if m.get('status') != 200: continue
    fp = f"{D}/{m['file']}"; head4 = open(fp, 'rb').read(4); sheets = []
    try:
        if head4 == b'PK\x03\x04':
            wb = openpyxl.load_workbook(fp, read_only=True, data_only=True)
            for ws in wb.worksheets: sheets.append([[('' if v is None else (v.isoformat()[:10] if hasattr(v, 'isoformat') else v)) for v in r] for r in ws.iter_rows(values_only=True)])
        else:
            wb = xlrd.open_workbook(fp, logfile=open('/dev/null', 'w'))
            for ws in wb.sheets(): sheets.append([ws.row_values(i) for i in range(ws.nrows)])
    except Exception as e:
        st['file_error'] += 1; print('ERR', m['file'], e, file=sys.stderr); continue
    for rows in sheets:
        hi = next((i for i, r in enumerate(rows[:10]) if any(norm(x) in ('TRACKING_NUMBER', 'PERMIT_NUMBER') for x in r)), None)
        if hi is None: st['sheet_no_header'] += 1; continue
        head = [{'PERMIT_NUMBER': 'TRACKING_NUMBER', 'PERMIT_ISSUE_DATE': 'ISSUE_DATE'}.get(norm(x), norm(x)) for x in rows[hi]]
        for r in rows[hi + 1:]:
            o = {head[j]: (str(v).strip() if not isinstance(v, float) else v) for j, v in enumerate(r) if j < len(head) and v not in ('', None)}
            t = str(o.get('TRACKING_NUMBER', '')).strip()
            if not t: continue
            o.update(_file=m['file'], _url=m['url'], _sha256=m['sha256'], _label=m['label'])
            out.write(json.dumps(o) + '\n'); st['rows'] += 1
            if t in seen: st['dup_tracking'] += 1; continue
            seen.add(t)
            if 'JOB_ADDRESS' in o:
                line = str(o['JOB_ADDRESS']).split('\n')[0]; zp = str(o.get('JOB_ZIP', ''))[:5]
            else:
                line = ' '.join(str(o.get(k, '')).strip() for k in ('STREET_NO', 'STREET_DIR', 'STREET_NAME')); zp = (re.findall(r'(\d{5})', str(o.get('CITY_STATE_ZIP', ''))) or [''])[-1]
            if isinstance(zp, float): zp = str(int(zp))
            d = day(o.get('ISSUE_DATE') or o.get('ISSUED_DATE'))
            ev.write(json.dumps({'id': t, 'apn': str(o.get('PARCEL_NO', '')).strip(), 'line': re.sub(r'\s+', ' ', line).strip(), 'unit': str(o.get('SPACE_SUITE_NUMBER', '')).strip() or None, 'zip': str(zp).split('.')[0], 'cities': None, 'date': d}) + '\n')
            st['unique'] += 1; st['y' + (d or '????')[:4]] += 1
out.close(); ev.close(); print(json.dumps(st, sort_keys=True))
