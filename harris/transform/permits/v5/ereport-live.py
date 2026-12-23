"""Parse the eReport files fetched from the live houstontx.gov archive page (source/houston-ereport-live), keep rows
not in the v3 Wayback CSV or the v2 2026 CSV (project_no + permit_date + permit_type), join by address, count new accounts."""
import sys, os, re, csv, json, html, zipfile, datetime, collections, glob, importlib.util
sys.path.insert(0, os.path.dirname(__file__)); import v5lib
src = f'{v5lib.V5}/source/houston-ereport-live'
HDR = ['zip code', 'permit date', 'permit type', 'project no', 'address', 'comments']
def docx_rows(p):
    x = zipfile.ZipFile(p).read('word/document.xml').decode('utf8')
    for r in re.findall(r'<w:tr[ >].*?</w:tr>', x, re.S):
        yield [html.unescape(''.join(re.findall(r'<w:t(?: [^>]*)?>([^<]*)</w:t>', c))).replace('\xa0', ' ').strip() for c in re.findall(r'<w:tc>.*?</w:tc>', r, re.S)]
def xlsx_rows(p):
    z = zipfile.ZipFile(p); ss = []
    if 'xl/sharedStrings.xml' in z.namelist():
        ss = [html.unescape(re.sub('<[^>]+>', '', s)) for s in re.findall(r'<si>(.*?)</si>', z.read('xl/sharedStrings.xml').decode(), re.S)]
    sheet = sorted(n for n in z.namelist() if n.startswith('xl/worksheets/sheet'))[0]
    for r in re.findall(r'<row[^>]*>(.*?)</row>', z.read(sheet).decode(), re.S):
        row = {}
        for c in re.finditer(r'<c r="([A-Z]+)\d+"([^>]*?)(?:/>|>(.*?)</c>)', r, re.S):
            col, a, b = c.group(1), c.group(2), c.group(3) or ''
            v = re.search(r'<v>(.*?)</v>', b, re.S); v = v.group(1) if v else ''
            if 't="s"' in a and v != '': v = ss[int(v)]
            elif 't="inlineStr"' in a: v = re.sub('<[^>]+>', '', b)
            row[col] = html.unescape(v)
        if row:
            n = max(ord(k[-1]) - 64 for k in row if len(k) == 1)
            yield [row.get(chr(65 + i), '') for i in range(n)]
def html_rows(p):
    t = open(p, encoding='latin-1').read()
    for r in re.findall(r'<tr.*?</tr>', t, re.S | re.I):
        yield [re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', '', c))).strip() for c in re.findall(r'<t[dh].*?</t[dh]>', r, re.S | re.I)]
def iso(v):
    v = str(v).strip()
    if re.fullmatch(r'\d+(\.\d+)?', v): return (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(v)))).isoformat()
    m = re.match(r'(\d{1,2})/(\d{1,2})/(\d{4})', v)
    if m: return f'{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}'
    m = re.match(r'(\d{4})[/-](\d{1,2})[/-](\d{1,2})', v)
    if m: return f'{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}'
    return v
held = set()
for f in [f'{v5lib.R}/repair/harris-tx-permits-v3/source/houston-wayback/houston-wayback.csv'] + glob.glob(f'{v5lib.R}/repair/harris-tx-permits-v2/source/houston/*.csv'):
    for r in csv.DictReader(open(f, encoding='utf8', errors='replace')):
        held.add((r.get('project_no', '').strip(), r.get('permit_date', '')[:10], r.get('permit_type', '').strip()))
print('held keys', len(held))
per, skipped, rows = {}, {}, []
for p in sorted(glob.glob(src + '/*')):
    fn = os.path.basename(p)
    if fn.endswith('.receipt.json'): continue
    ext = fn.lower().rsplit('.', 1)[-1]; head = open(p, 'rb').read(4)
    try:
        if head[:2] == b'PK' and ext == 'docx': it = docx_rows(p)
        elif head[:2] == b'PK': it = xlsx_rows(p)
        elif head[:1] == b'<' or ext == 'html': it = html_rows(p)
        else: skipped[fn] = f'type_{ext}'; continue
        n, inside = 0, False
        for r in it:
            c = [x.strip() for x in r]
            if [x.lower() for x in c[:6]] == HDR: inside = True; continue
            if not inside or len(c) < 6 or not re.fullmatch(r'\d{5}(-\d{4})?', c[0] or ''): continue
            rows.append((fn, c[0][:5], iso(c[1]), c[2], c[3].strip(), c[4], c[5])); n += 1
        if inside: per[fn] = n
        else: skipped[fn] = 'no_ereport_header'
    except Exception as e: skipped[fn] = f'error: {e}'
w = csv.writer(open(f'{v5lib.V5}/work/ereport-live.csv', 'w', newline='')); w.writerow(['source_file', 'zip_code', 'permit_date', 'permit_type', 'project_no', 'address', 'comments']); w.writerows(rows)
new_rows = [r for r in rows if (r[4], r[2][:10], r[3].strip()) not in held]
print('files read', len(per), 'rows', len(rows), 'rows not held', len(new_rows), 'skipped', skipped)
idx = v5lib.index(); have = v5lib.have(); meth = collections.Counter(); accts = set(); seen = set(); byyear = collections.Counter()
for fn, z, d, pt, pn, addr, com in new_rows:
    k = (pn, d, pt)
    if k in seen: continue
    seen.add(k); a, m = idx.join(addr, z); meth[m] += 1; byyear[d[:4]] += 1
    if a: accts.add(a)
new = accts - have
open(f'{v5lib.V5}/work/new-ereport-live.txt', 'w').write('\n'.join(sorted(new)) + '\n')
print(json.dumps({'distinct_new_rows': len(seen), 'by_year': dict(sorted(byyear.items())), 'join': dict(meth), 'joined_accounts': len(accts), 'new_accounts': len(new), 'points': round(100 * len(new) / v5lib.DENOM, 3)}))
