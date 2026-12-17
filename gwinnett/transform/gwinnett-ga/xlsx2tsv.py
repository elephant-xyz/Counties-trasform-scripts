#!/usr/bin/env python3
"""Stream the first sheet of an .xlsx to TSV (stdlib only). Cells are written as their raw
text value (shared strings resolved; numbers as stored; dates left as Excel serials, marked
in the header by nothing - the caller converts). Tabs/newlines inside values become spaces.
Usage: python3 -I xlsx2tsv.py <in.xlsx> <out.tsv>"""
import sys, zipfile, re
import xml.etree.ElementTree as ET
NS = '{http://schemas.openxmlformats.org/spreadsheetml/2006/main}'
src, dst = sys.argv[1], sys.argv[2]
z = zipfile.ZipFile(src)
names = z.namelist()
ss = []
if 'xl/sharedStrings.xml' in names:
    with z.open('xl/sharedStrings.xml') as f:
        for ev, el in ET.iterparse(f, events=('end',)):
            if el.tag == NS + 'si':
                ss.append(''.join(t.text or '' for t in el.iter(NS + 't')))
                el.clear()
sheet = sorted(n for n in names if re.match(r'xl/worksheets/sheet\d+\.xml$', n))[0]
def col_idx(ref):
    n = 0
    for ch in ref:
        if ch.isalpha(): n = n * 26 + (ord(ch.upper()) - 64)
        else: break
    return n - 1
clean = lambda s: s.replace('\t', ' ').replace('\r', ' ').replace('\n', ' ')
rows = 0
with z.open(sheet) as f, open(dst, 'w', encoding='utf-8') as out:
    for ev, el in ET.iterparse(f, events=('end',)):
        if el.tag == NS + 'row':
            vals = {}
            for c in el.findall(NS + 'c'):
                t = c.get('t'); i = col_idx(c.get('r'))
                if t == 'inlineStr':
                    v = ''.join(x.text or '' for x in c.iter(NS + 't'))
                else:
                    ve = c.find(NS + 'v'); v = ve.text if ve is not None and ve.text is not None else ''
                    if t == 's' and v != '': v = ss[int(v)]
                vals[i] = clean(v)
            if vals:
                m = max(vals) + 1
                out.write('\t'.join(vals.get(i, '') for i in range(m)) + '\n')
            rows += 1
            el.clear()
print(f'{src}: {rows} rows -> {dst}')
