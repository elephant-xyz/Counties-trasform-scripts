#!/usr/bin/env python3
"""Parse the Town of Garner SmartGov "Permit Detail Statistics" PDFs (manual browser exports, track-b/garner/raw)
into one row per printed case: track-b/garner/rows.ndjson.

Layout (landscape 792x612, Helvetica 10; case-type headings Helvetica-Bold 11):
  col 1  x < 240        case number (first line), then free-text description lines
  col 2  240 <= x < 330 status, centred ("7. CLOSED"; wraps over lines)
  col 3  330 <= x < 495 site address lines, last one "CITY, NC ZIP"
  labels 495 <= x < 600 Submitted / Technically Complete / Approved / Ready to Issue / Issued
  dates  600 <= x < 655
  stats  x >= 655       In Process / Waiting / Total Days / Total Cycles
A case starts on the line that carries "Submitted:"; it may continue onto the next page. Read-only on the PDFs.
Usage: garner-parse.py <raw-dir> <out.ndjson>
"""
import json, re, sys, hashlib, os
from concurrent.futures import ProcessPoolExecutor
import pdfplumber

LABELS = {'Submitted:': 'submitted', 'Technically Complete:': 'technically_complete', 'Approved:': 'approved',
          'Ready to Issue:': 'ready_to_issue', 'Issued:': 'issued'}
STATS = {'In Process:': 'in_process', 'Waiting:': 'waiting', 'Total Days:': 'total_days', 'Total Cycles:': 'total_cycles'}
DATE = re.compile(r'^\d{2}/\d{2}/\d{4}$')


def lines_of(page):
    ws = page.extract_words(extra_attrs=['fontname', 'size'], keep_blank_chars=False, use_text_flow=False)
    rows = {}
    for w in ws:
        k = round(w['top'] / 2)  # same baseline within ~2pt
        rows.setdefault(k, []).append(w)
    return [sorted(v, key=lambda w: w['x0']) for _, v in sorted(rows.items())]


def parse_file(path):
    name = os.path.basename(path)
    out, cur, ctype, header = [], None, None, None
    with pdfplumber.open(path) as pdf:
        npages = len(pdf.pages)
        for pi, page in enumerate(pdf.pages, 1):
            for ln in lines_of(page):
                text = ' '.join(w['text'] for w in ln)
                if ln[0]['top'] < 90:  # page header: title + date range
                    if header is None and re.search(r'\d+/\d+/\d{4} to \d+/\d+/\d{4}', text):
                        header = re.search(r'(\d+/\d+/\d{4}) to (\d+/\d+/\d{4})', text).groups()
                    continue
                if all('Bold' in w['fontname'] for w in ln):
                    ctype = text.strip(); continue
                c1 = [w['text'] for w in ln if w["x0"] < 240]
                c2 = [w['text'] for w in ln if 240 <= w["x0"] < 330]
                c3 = [w['text'] for w in ln if 330 <= w['x0'] < 495]
                lab = ' '.join(w['text'] for w in ln if 495 <= w['x0'] < 600)
                dt = [w['text'] for w in ln if 600 <= w['x0'] < 655]
                st = ' '.join(w['text'] for w in ln if w['x0'] >= 655)
                if lab == 'Submitted:':
                    if cur: out.append(cur)
                    cur = {'file': name, 'page': pi, 'pages': npages, 'case_type': ctype, 'number': c1[0] if c1 else None,
                           'desc': [], 'status': [], 'addr': [], 'dates': {}, 'stats': {}}
                    c1 = c1[1:]
                if cur is None:
                    raise SystemExit(f'{name} p{pi}: text before the first case: {text!r}')
                if c1: cur['desc'].append(' '.join(c1))
                if c2: cur['status'].append(' '.join(c2))
                if c3: cur['addr'].append(' '.join(c3))
                if lab:
                    if lab not in LABELS: raise SystemExit(f'{name} p{pi}: unknown label {lab!r} in {text!r}')
                    d = ' '.join(dt)
                    if d and not DATE.match(d): raise SystemExit(f'{name} p{pi}: bad date {d!r}')
                    cur['dates'][LABELS[lab]] = d or None
                elif dt:
                    raise SystemExit(f'{name} p{pi}: date without label: {text!r}')
                m = re.match(r'^(In Process:|Waiting:|Total Days:|Total Cycles:)\s*(-?\d+)?$', st)
                if st:
                    if not m: raise SystemExit(f'{name} p{pi}: bad stats {st!r}')
                    cur['stats'][STATS[m.group(1)]] = int(m.group(2)) if m.group(2) else None
        if cur: out.append(cur)
    for r in out:
        r['status'] = ' '.join(r['status']) or None
        r['desc'] = ' '.join(r['desc']) or None
        r['report_range'] = header
    return name, npages, out


if __name__ == '__main__':
    raw, dst = sys.argv[1], sys.argv[2]
    files = sorted(os.path.join(raw, f) for f in os.listdir(raw) if f.endswith('.pdf'))
    receipts = []
    with ProcessPoolExecutor(max_workers=6) as ex, open(dst, 'w') as fo:
        for (name, npages, rows), f in zip(ex.map(parse_file, files), files):
            sha = hashlib.sha256(open(f, 'rb').read()).hexdigest()
            receipts.append({'file': name, 'pages': npages, 'cases_printed': len(rows), 'sha256': sha, 'bytes': os.path.getsize(f)})
            for r in rows: fo.write(json.dumps(r) + '\n')
            print(name, npages, len(rows), file=sys.stderr, flush=True)
    json.dump(receipts, open(os.path.join(os.path.dirname(dst), 'parse-receipts.json'), 'w'), indent=1)
