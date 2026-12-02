# Flatten the Houston weekly Web eReport files (xlsx, or HTML-table .xls) into one CSV.
# usage: python3 -I houston-ereport-to-csv.py <source/houston>
import csv, html, json, re, sys, zipfile, datetime, os, hashlib
root = sys.argv[1]; fdir = os.path.join(root, 'files')
HDR = ['Zip Code', 'Permit Date', 'Permit Type', 'Project No', 'Address', 'Comments']
def xlsx_rows(p):
    z = zipfile.ZipFile(p)
    ss = []
    if 'xl/sharedStrings.xml' in z.namelist():
        ss = [html.unescape(re.sub('<[^>]+>', '', s)) for s in re.findall(r'<si>(.*?)</si>', z.read('xl/sharedStrings.xml').decode(), re.S)]
    sheet = [n for n in z.namelist() if n.startswith('xl/worksheets/sheet')][0]
    for r in re.findall(r'<row[^>]*>(.*?)</row>', z.read(sheet).decode(), re.S):
        row = {}
        for c in re.finditer(r'<c r="([A-Z]+)\d+"([^>]*?)(?:/>|>(.*?)</c>)', r, re.S):
            col, a, b = c.group(1), c.group(2), c.group(3) or ''
            v = re.search(r'<v>(.*?)</v>', b, re.S); v = v.group(1) if v else ''
            if 't="s"' in a and v != '': v = ss[int(v)]
            elif 't="inlineStr"' in a: v = re.sub('<[^>]+>', '', b)
            row[col] = html.unescape(v)
        if row:
            n = max(ord(k[-1]) - 64 for k in row)
            yield [row.get(chr(65 + i), '') for i in range(n)]
def html_rows(p):
    t = open(p, encoding='latin-1').read()
    for r in re.findall(r'<tr.*?</tr>', t, re.S | re.I):
        yield [re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', '', c))).strip() for c in re.findall(r'<t[dh].*?</t[dh]>', r, re.S | re.I)]
def iso(v):
    v = str(v).strip()
    if re.fullmatch(r'\d+(\.\d+)?', v):
        return (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(v)))).isoformat()
    m = re.match(r'(\d{1,2})/(\d{1,2})/(\d{4})', v)
    if m: return f'{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}'
    m = re.match(r'(\d{4})[/-](\d{1,2})[/-](\d{1,2})', v)
    if m: return f'{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}'
    return v
out = os.path.join(root, 'houston-ereport.csv'); stats = {}
with open(out, 'w', newline='') as fo:
    w = csv.writer(fo); w.writerow(['source_file', 'zip_code', 'permit_date', 'permit_type', 'project_no', 'address', 'comments'])
    for fn in sorted(os.listdir(fdir)):
        if fn.endswith('.json'): continue
        p = os.path.join(fdir, fn)
        rows = xlsx_rows(p) if zipfile.is_zipfile(p) else html_rows(p)
        hdr = False; n = 0
        for r in rows:
            r = [str(x).strip() for x in r]
            if not hdr:
                if len(r) >= 5 and r[0] == 'Zip Code' and r[3] == 'Project No': hdr = True
                continue
            if len(r) < 5 or not r[3]: continue
            r += [''] * (6 - len(r))
            w.writerow([fn, r[0], iso(r[1]), r[2], r[3], r[4], r[5]]); n += 1
        stats[fn] = n
        if not hdr: print('NO HEADER', fn)
h = hashlib.sha256(open(out, 'rb').read()).hexdigest()
json.dump({'file': 'houston-ereport.csv', 'rows': sum(stats.values()), 'sha256': h, 'per_file': stats}, open(out + '.receipt.json', 'w'), indent=2)
print(sum(stats.values()), 'rows')
