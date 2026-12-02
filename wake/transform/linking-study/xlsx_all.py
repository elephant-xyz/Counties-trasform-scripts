# Dump all sheets of an xlsx as NDJSON rows: {"sheet":name,"r":rownum,"v":{colidx:value}}; stdlib only.
import sys, zipfile, json, re, xml.etree.ElementTree as ET
NS = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
R='{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
def col(ref):
    n = 0
    for ch in re.match(r'[A-Z]+', ref).group(0): n = n * 26 + ord(ch) - 64
    return n - 1
path = sys.argv[1]; maxrows = int(sys.argv[2]) if len(sys.argv) > 2 else 10**9
z = zipfile.ZipFile(path); ss = []
if 'xl/sharedStrings.xml' in z.namelist():
    for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', NS):
        ss.append(''.join(t.text or '' for t in si.iter('{%s}t' % NS['m'])))
wb = ET.fromstring(z.read('xl/workbook.xml'))
rels = ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))
rmap = {r.get('Id'): r.get('Target') for r in rels}
for s in wb.find('m:sheets', NS):
    tgt = rmap[s.get(R)]; tgt = tgt.lstrip('/'); tgt = tgt if tgt.startswith('xl/') else 'xl/' + tgt
    n = 0
    for ev, r in ET.iterparse(z.open(tgt)):
        if r.tag != '{%s}row' % NS['m']: continue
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
            if x not in (None, ''): vals[col(c.get('r'))] = x
        r.clear()
        if vals:
            print(json.dumps({'sheet': s.get('name'), 'r': n, 'v': vals}, default=str)); n += 1
            if n >= maxrows: break
