#!/usr/bin/env python3
# Parse City of Surprise commercial permit-list PDFs (Permits Issued For Construction / Commercial Permits Completed /
# Under Review), Internet Archive copies in source/surprise-wayback (manifest.json), into rows-pdf.ndjson.gz with the
# same field names as the spreadsheet versions (Business Name, Address, SQFT, Issue Date / Final Date, Permit_#,
# _group = section heading). Columns located from the header line (pdftotext -layout). Usage: parse-surprise-pdf.py <dir>
import sys, json, gzip, re, subprocess, collections
D = sys.argv[1]
man = json.load(open(f'{D}/manifest.json'))
out = gzip.open(f'{D}/rows-pdf.ndjson.gz', 'wt'); st = collections.Counter()
for m in man:
    if not m.get('present'): continue
    f = f"{D}/{m['file']}"
    if open(f, 'rb').read(5) != b'%PDF-': continue
    txt = subprocess.run(['pdftotext', '-layout', f, '-'], capture_output=True, text=True, errors='replace').stdout
    title = next((l.strip() for l in txt.split('\n') if re.search(r'(?i)permits|projects', l) and 'Business Name' not in l), '')
    if re.search(r'(?i)under review|projects', title): st['skipped_not_issued_or_completed'] += 1; continue
    datecol = 'Final Date' if re.search(r'(?i)completed', title) else 'Issue Date'
    cols = None; group = None; n = 0
    for line in txt.split('\n'):
        if 'Business Name' in line and 'Address' in line:
            cols = (line.index('Address'), line.index('SQFT') if 'SQFT' in line else None); continue
        if not cols: continue
        mm = re.search(r'(\d{1,2}/\d{1,2}/\d{2,4})\s+(\d{8,12})\s*$', line)
        if not mm:
            s = line.strip()
            if s and s.upper() == s and not re.search(r'\d{4,}', s) and len(s) < 60 and not s.startswith('Page'): group = s
            continue
        a, b = cols
        addr = line[max(0, a - 2): (b - 6) if b else mm.start()].strip()
        addr = re.sub(r'\s+[\d,]+$', '', addr).strip()
        rec = {'Business Name': line[:max(0, a - 2)].strip(), 'Address': addr, datecol: mm.group(1), 'Permit_#': mm.group(2),
               '_permit_number': mm.group(2), '_group': group, '_title': title, '_source_file': m['file'], '_wayback_url': m['url'],
               '_original_url': m['original_url'], '_sha256': m['sha256']}
        out.write(json.dumps(rec) + '\n'); n += 1
    st['rows'] += n; st['pdf_files'] += 1
out.close(); print(json.dumps(st))
