#!/usr/bin/env python3
# v5 build: parse the Glendale BP505 "Combined Building Permits Report" PDFs (Jan 2003 - Feb 2004) fetched from the Internet Archive into
# source/glendale-wayback-missing{,-retry}/files (receipts in each manifest.ndjson) -> derived/glendale-bp505.rows.ndjson.gz.
# Same row logic as scripts/parse-glendale-missing.py, plus the construction type column and the capture URL. HNBP120 files (2009) in the
# same folder are not read here (v5 adds only the BP505 months). No network.
import json, gzip, re, subprocess, collections, glob, os
V5 = os.environ['COUNTY_REPAIR_JOB_DIR'] + '/repair/maricopa-az-permits-v5/'
PN = re.compile(r'^\s{0,6}(\d{5,7}(?:-\d+)?)\s+'); DATE = re.compile(r'(\d{2})/(\d{2})/(\d{4})')
urls = {}
for d in ('source/glendale-wayback-missing', 'source/glendale-wayback-missing-retry'):
    for l in open(V5 + d + '/manifest.ndjson'):
        r = json.loads(l)
        if r.get('file') and r.get('status') == 200: urls[d + '/' + r['file']] = (r['final_url'], r['sha256'])
out = gzip.open(V5 + 'derived/glendale-bp505.rows.ndjson.gz', 'wt'); stat = collections.Counter(); seen = set()
for rel in sorted(urls):
    f = V5 + rel
    if not open(f, 'rb').read(5).startswith(b'%PDF'): continue
    txt = subprocess.run(['pdftotext', '-layout', f, '-'], capture_output=True, text=True, errors='replace').stdout
    if 'BP505' not in txt: stat['not_bp505:' + os.path.basename(f)] += 1; continue
    url, sha = urls[rel]
    if not url.startswith('https://web.archive.org/web/') or 'glendaleaz.com' not in url or 'gismaps' in url: raise SystemExit('unexpected capture url ' + url)
    cols = None
    for line in txt.split('\n'):
        if 'Property Street Address' in line:
            a = line.index('Property Street Address'); nxt = [line.index(k) for k in ('License No', 'Construction Type') if k in line and line.index(k) > a]
            cols = (a, min(nxt) if nxt else None, line.index('Construction Type') if 'Construction Type' in line else None); continue
        mm = PN.match(line); d = DATE.search(line)
        if not mm or not cols or not d: continue
        a, b, ct = cols; seg = line[max(0, a - 6): (b - 1) if b else None]; addr = None
        for x in re.finditer(r"(?:(?<=\s)|^)(\d{1,6}\s+[NSEW]?\s*[A-Z0-9][A-Z0-9 '&./-]*)", seg): addr = re.sub(r'\s+', ' ', x.group(1).strip())
        tail = line[(b - 1) if b else len(line):]
        ctype = re.sub(r'\s+', ' ', re.sub(r'\s+[\d,.]+\s*$', '', re.sub(r'^\s*[A-Z]?\d{3,7}[A-Z]?\s+', '', tail))).strip() or None
        iso = f'{d.group(3)}-{d.group(1)}-{d.group(2)}'; k = (mm.group(1), iso)
        if k in seen: stat['repeated_row'] += 1; continue
        seen.add(k); stat['rows'] += 1; stat['with_address' if addr else 'no_address'] += 1
        out.write(json.dumps({'report': 'BP505', 'permit_number': mm.group(1), 'issued_date': iso, 'address': addr, 'construction_type': ctype, 'source_file': rel, 'wayback_url': url, 'sha256': sha}) + '\n')
    stat['files'] += 1
out.close(); print(json.dumps(stat))
