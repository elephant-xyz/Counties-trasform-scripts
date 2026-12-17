#!/usr/bin/env python3
# Parse City of Glendale (AZ) Hansen permit reports (HNBP120 "Combined Building Permits Report", HNBP160
# "Building Permit Application/Issued Report") archived by the Internet Archive (source/glendale-wayback, manifest.json)
# into rows.ndjson.gz: one row per permit line, with the receipt (wayback url, sha256) of the PDF it came from.
# Columns are located from the header line of each page (pdftotext -layout). Usage: parse-glendale-hansen.py <dir>
import sys, json, gzip, re, subprocess, collections
D = sys.argv[1]
man = json.load(open(f'{D}/manifest.json'))
out = gzip.open(f'{D}/rows.ndjson.gz', 'wt'); stat = collections.Counter(); n = 0
PN = re.compile(r'^\s{0,4}(\d{5,7}(?:-\d+)?)\s{2,}')
DATE = re.compile(r'\d{2}/\d{2}/\d{4}')
for m in man:
    if not m.get('present'): continue
    f = f"{D}/{m['file']}"
    try: txt = subprocess.run(['pdftotext', '-layout', f, '-'], capture_output=True, text=True, errors='replace').stdout
    except Exception: stat['pdftotext_fail'] += 1; continue
    kind = 'HNBP120' if 'HNBP120' in txt else 'HNBP160' if 'HNBP160' in txt else None
    if not kind: stat['not_hansen_report'] += 1; continue
    cols = None; rows_here = 0
    for line in txt.split('\n'):
        if 'Property Street Address' in line:
            a = line.index('Property Street Address')
            nxt = [line.index(k) for k in ('License No', 'Construction Type') if k in line and line.index(k) > a]
            cols = (a, min(nxt) if nxt else None); continue
        mm = PN.match(line)
        if not mm or not cols: continue
        dates = DATE.findall(line)
        a, b = cols
        seg = line[max(0, a - 6): (b - 1) if b else None]
        am = re.search(r'(?<!\S)(\d{1,6}(?:-[A-Z0-9]+)?\s+(?:[NSEW]\s+)?[A-Z0-9].*?)\s*$', seg.strip()) if seg.strip() else None
        # address = the last run starting with a house number in the address column window
        addr = None
        for x in re.finditer(r'(?:(?<=\s)|^)(\d{1,6}\s+[NSEW]?\s*[A-Z0-9][A-Z0-9 \'&./-]*)', seg):
            addr = x.group(1).strip()
        rest = line[(b or len(line)):].strip() if b else ''
        rec = {'report': kind, 'permit_number': mm.group(1), 'permit_type': line[mm.end():].split('  ')[0].strip(),
               'dates': dates, 'address': re.sub(r'\s+', ' ', addr) if addr else None, 'tail': re.sub(r'\s{2,}', ' | ', rest),
               'line': line.rstrip(), 'source_file': m['file'], 'wayback_url': m['url'], 'original_url': m['original_url'], 'sha256': m['sha256']}
        parts = [x for x in rec['tail'].split(' | ') if x]
        rec['construction_type'] = next((x for x in parts if re.search(r'[A-Z]{3}', x)), None)
        if kind == 'HNBP120': rec['issued_date'] = dates[0] if dates else None
        else:
            # HNBP160: Application Date then (optional) Issued Date
            rec['application_date'] = dates[0] if dates else None; rec['issued_date'] = dates[1] if len(dates) > 1 else None
        out.write(json.dumps(rec) + '\n'); n += 1; rows_here += 1
        stat['with_address' if addr else 'no_address'] += 1
    stat[f'files_{kind}'] += 1
    if not rows_here: stat['files_without_rows'] += 1
out.close(); print(json.dumps({'rows': n, **stat}))
