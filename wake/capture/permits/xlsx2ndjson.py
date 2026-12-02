# Minimal XLSX -> NDJSON (first sheet), stdlib only. Row objects keyed by the header row (first row whose cells
# include 'Permit Number'); each line also carries file id, sheet row number. Excel serial dates left as numbers.
import sys, zipfile, json, re, xml.etree.ElementTree as ET
NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
def col(ref):
    n = 0
    for ch in re.match(r'[A-Z]+', ref).group(0): n = n * 26 + ord(ch) - 64
    return n - 1
def read(path):
    z = zipfile.ZipFile(path); ss = []
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS):
            ss.append(''.join(t.text or '' for t in si.iter('{%s}t' % NS['m'])))
    sheets = sorted(n for n in z.namelist() if re.match(r'xl/worksheets/sheet\d+\.xml', n))
    root = ET.fromstring(z.read(sheets[0])); rows = []
    for r in root.iter('{%s}row' % NS['m']):
        vals = {}
        for c in r.findall('m:c', NS):
            t = c.get('t'); v = c.find('m:v', NS); isv = c.find('m:is', NS)
            if t == 's' and v is not None: x = ss[int(v.text)]
            elif t == 'inlineStr' and isv is not None: x = ''.join(tt.text or '' for tt in isv.iter('{%s}t' % NS['m']))
            elif v is not None:
                x = v.text
                if t not in ('str', 'e', 'b'):
                    try: f = float(x); x = int(f) if f.is_integer() else f
                    except ValueError: pass
            else: x = None
            vals[col(c.get('r'))] = x
        rows.append((int(r.get('r')), vals))
    return rows, len(sheets)
fid, path = sys.argv[1], sys.argv[2]
rows, nsheets = read(path); hdr = None
for rn, vals in rows:
    if hdr is None:
        if any(isinstance(v, str) and v.strip().lower() == 'permit number' for v in vals.values()): hdr = {k: str(v).strip() for k, v in vals.items() if v is not None}
        continue
    if not any(v not in (None, '') for v in vals.values()): continue
    print(json.dumps({'file_id': int(fid), 'sheet_row': rn, 'row': {hdr.get(k, f'col{k}'): v for k, v in vals.items()}}))
print(json.dumps({'file_id': int(fid), 'meta': True, 'sheets': nsheets, 'header': list(hdr.values()) if hdr else None}), file=sys.stderr)
