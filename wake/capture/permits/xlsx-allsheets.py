# XLSX (all sheets) -> NDJSON rows keyed by each sheet's header row (the row holding 'Permit Number'). stdlib only.
import sys, zipfile, json, re, xml.etree.ElementTree as ET
N = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
def col(ref):
    n = 0
    for ch in re.match(r'[A-Z]+', ref).group(0): n = n * 26 + ord(ch) - 64
    return n - 1
fid, path = sys.argv[1], sys.argv[2]
z = zipfile.ZipFile(path)
ss = [''.join(t.text or '' for t in si.iter(N + 't')) for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall(N + 'si')] if 'xl/sharedStrings.xml' in z.namelist() else []
wb = ET.fromstring(z.read('xl/workbook.xml')); names = [s.get('name') for s in wb.iter(N + 'sheet')]
sheets = sorted((n for n in z.namelist() if re.match(r'xl/worksheets/sheet\d+\.xml', n)), key=lambda n: int(re.search(r'(\d+)', n.split('/')[-1]).group(1)))
for si, sh in enumerate(sheets):
    hdr = None
    for r in ET.fromstring(z.read(sh)).iter(N + 'row'):
        vals = {}
        for c in r.findall(N + 'c'):
            t = c.get('t'); v = c.find(N + 'v'); isv = c.find(N + 'is')
            if t == 's' and v is not None: x = ss[int(v.text)]
            elif t == 'inlineStr' and isv is not None: x = ''.join(tt.text or '' for tt in isv.iter(N + 't'))
            elif v is not None:
                x = v.text
                if t not in ('str', 'e', 'b'):
                    try: f = float(x); x = int(f) if f.is_integer() else f
                    except ValueError: pass
            else: x = None
            vals[col(c.get('r'))] = x
        if hdr is None:
            if any(isinstance(v, str) and v.strip().lower() == 'permit number' for v in vals.values()): hdr = {k: str(v).strip() for k, v in vals.items() if v is not None}
            continue
        if not any(v not in (None, '') for v in vals.values()): continue
        print(json.dumps({'file_id': int(fid), 'sheet': names[si] if si < len(names) else si, 'sheet_row': int(r.get('r')), 'row': {hdr.get(k, f'col{k}'): v for k, v in vals.items()}}))
