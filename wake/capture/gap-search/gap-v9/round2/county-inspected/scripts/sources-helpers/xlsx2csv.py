import sys, zipfile, re, csv, xml.etree.ElementTree as ET
ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
R = '{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id'
z = zipfile.ZipFile(sys.argv[1]); out = sys.argv[2]
ss = []
if 'xl/sharedStrings.xml' in z.namelist():
    for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si', ns):
        ss.append(''.join(t.text or '' for t in si.iter('{%s}t' % ns['m'])))
wb = ET.fromstring(z.read('xl/workbook.xml'))
rels = {r.get('Id'): r.get('Target') for r in ET.fromstring(z.read('xl/_rels/workbook.xml.rels'))}
def col(c):
    n = 0
    for ch in re.match(r'[A-Z]+', c).group(0): n = n * 26 + ord(ch) - 64
    return n - 1
for s in wb.find('m:sheets', ns):
    name = s.get('name'); t = rels[s.get(R)].lstrip('/'); t = t if t.startswith('xl/') else 'xl/' + t
    rows = []
    for _, el in ET.iterparse(z.open(t)):
        if el.tag.endswith('}row'):
            r = {}
            for c in el.findall('m:c', ns):
                v = c.find('m:v', ns); ty = c.get('t')
                if ty == 'inlineStr': val = ''.join(x.text or '' for x in c.iter('{%s}t' % ns['m']))
                elif v is None: continue
                elif ty == 's': val = ss[int(v.text)]
                else: val = v.text
                r[col(c.get('r'))] = val
            if r: rows.append([r.get(i, '') for i in range(max(r) + 1)])
            el.clear()
    fn = out + '/' + re.sub(r'[^A-Za-z0-9]+', '_', name) + '.csv'
    csv.writer(open(fn, 'w', newline='')).writerows(rows)
    print(name, len(rows), fn)
