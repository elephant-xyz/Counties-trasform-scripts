#!/usr/bin/env python3
# Parse the Glendale permit reports (BP505 2003-2004, HNBP120 2006-2009) fetched from the Internet Archive into
# source/glendale-wayback-missing; same column logic as v3 parse-glendale-hansen.py. Writes join/glendale-missing.records.ndjson.gz
import json, gzip, re, subprocess, collections, glob, os
V5 = os.environ['COUNTY_REPAIR_JOB_DIR'] + '/repair/maricopa-az-permits-v5/'
D = V5 + 'source/glendale-wayback-missing/'
PN = re.compile(r'^\s{0,6}(\d{5,7}(?:-\d+)?)\s+'); DATE = re.compile(r'(\d{2})/(\d{2})/(\d{4})')
out = gzip.open(V5 + 'join/glendale-missing.records.ndjson.gz', 'wt'); stat = collections.Counter(); months = collections.Counter(); seen = set()
for f in sorted(glob.glob(D + 'files/*') + glob.glob(D[:-1] + '-retry/files/*')):
    if not open(f, 'rb').read(5).startswith(b'%PDF'): continue
    txt = subprocess.run(['pdftotext', '-layout', f, '-'], capture_output=True, text=True, errors='replace').stdout
    kind = 'HNBP120' if re.search('HNBP120', txt, re.I) else 'BP505' if 'BP505' in txt else None
    if not kind: stat['not_a_permit_list:' + os.path.basename(f)] += 1; continue
    cols = None; n = 0
    for line in txt.split('\n'):
        if 'Property Street Address' in line:
            a = line.index('Property Street Address'); nxt = [line.index(k) for k in ('License No', 'Construction Type') if k in line and line.index(k) > a]
            cols = (a, min(nxt) if nxt else None); continue
        mm = PN.match(line); d = DATE.search(line)
        if not mm or not cols or not d: continue
        a, b = cols; seg = line[max(0, a - 6): (b - 1) if b else None]; addr = None
        for x in re.finditer(r"(?:(?<=\s)|^)(\d{1,6}\s+[NSEW]?\s*[A-Z0-9][A-Z0-9 '&./-]*)", seg): addr = re.sub(r'\s+', ' ', x.group(1).strip())
        iso = f'{d.group(3)}-{d.group(1)}-{d.group(2)}'; k = (mm.group(1), iso)
        if k in seen: continue
        seen.add(k); n += 1; months[iso[:7]] += 1; stat['with_address' if addr else 'no_address'] += 1
        out.write(json.dumps({'id': f'{mm.group(1)}|{iso}', 'permit': mm.group(1), 'date': iso, 'line': addr, 'cities': ['GLENDALE', 'PEORIA', 'PHOENIX'], 'report': kind, 'source_file': os.path.basename(f)}) + '\n')
    stat['files_' + kind] += 1
    if not n: stat['files_without_rows'] += 1
out.close(); print(json.dumps(stat)); print(sorted(months.items()))
