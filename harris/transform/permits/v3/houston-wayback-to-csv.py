# Flatten the City of Houston weekly "Web eReport" files recovered from the Internet Archive (docx tables,
# xlsx, HTML-table .xls) into one CSV, same columns as v2's houston-ereport.csv plus the capture URL.
# Only files whose table header is the eReport header are read; others are listed as skipped.
# usage: python3 -I houston-wayback-to-csv.py <source/houston-wayback>
import csv, html, json, re, sys, zipfile, datetime, os, hashlib
root = sys.argv[1]; fdir = os.path.join(root, 'files')
manifest = {m['file']: m for m in json.load(open(os.path.join(root, 'manifest.json'))) if m.get('present')}
HDR = ['zip code', 'permit date', 'permit type', 'project no', 'address', 'comments']
def docx_rows(p):
    x = zipfile.ZipFile(p).read('word/document.xml').decode('utf8')
    for r in re.findall(r'<w:tr[ >].*?</w:tr>', x, re.S):
        yield [html.unescape(''.join(re.findall(r'<w:t(?: [^>]*)?>([^<]*)</w:t>', c))).replace('\xa0', ' ').strip()
               for c in re.findall(r'<w:tc>.*?</w:tc>', r, re.S)]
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
out = os.path.join(root, 'houston-wayback.csv'); per, skipped = {}, {}
with open(out, 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['source_file', 'wayback_url', 'zip_code', 'permit_date', 'permit_type', 'project_no', 'address', 'comments'])
    for fn in sorted(manifest):
        p = os.path.join(fdir, fn); ext = fn.lower().rsplit('.', 1)[-1]
        try:
            if ext == 'docx': rows = docx_rows(p)
            elif ext == 'xlsx': rows = xlsx_rows(p)
            elif ext == 'xls':
                head = open(p, 'rb').read(4)
                rows = xlsx_rows(p) if head[:2] == b'PK' else html_rows(p) if head[:1] == b'<' else None
                if rows is None: skipped[fn] = 'binary_xls'; continue
            else: skipped[fn] = f'type_{ext}'; continue
            n, inside = 0, False
            for r in rows:
                cells = [c.strip() for c in r]
                if [c.lower() for c in cells[:6]] == HDR: inside = True; continue
                if not inside or len(cells) < 6 or not re.fullmatch(r'\d{5}(-\d{4})?', cells[0] or ''): continue
                w.writerow([fn, manifest[fn]['url'], cells[0][:5], iso(cells[1]), cells[2], cells[3].strip(), cells[4], cells[5]]); n += 1
            if inside: per[fn] = n
            else: skipped[fn] = 'no_ereport_header'
        except Exception as e:
            skipped[fn] = f'error: {e}'
sha = hashlib.sha256(open(out, 'rb').read()).hexdigest()
json.dump({'file': 'houston-wayback.csv', 'rows': sum(per.values()), 'files_read': len(per), 'sha256': sha, 'per_file': per, 'skipped': skipped},
          open(out + '.receipt.json', 'w'), indent=1)
print(json.dumps({'rows': sum(per.values()), 'files_read': len(per), 'skipped': len(skipped)}))
