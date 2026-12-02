#!/usr/bin/env python3
import os
"""Parse archived Cary 'Permits Issued' monthly PDFs (raw/reports/raw/*.pdf) -> work/report-permits.ndjson, then measure
novelty against every held Cary permit number and address hits on the v11 gap list (diagnostic; nothing linked).
Run with the scratch venv python (pypdf): venv/bin/python -I parse-reports.py"""
import json, csv, re, glob, collections as C
from pathlib import Path
import pypdf
W = Path(os.environ['WAKE_WORK_DIR']); OUT = W / 'track-e/gap-v11/cary'
_src = (W / 'track-d/scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns)
addr_key, SUF, DIR = _ns['key'], _ns['SUF'], _ns['DIR']
rec = {json.loads(l)['file']: json.loads(l) for l in open(OUT / 'raw/reports/receipts.ndjson') if json.loads(l).get('status') == 200}
PN = re.compile(r'\b(\d{2}-\d{8})\s+(.*)')
DATE = re.compile(r'\d{1,2}/\d{1,2}/\d{4}')
rows = []
for fp in sorted(glob.glob(str(OUT / 'raw/reports/raw/*.pdf'))):
    rel = 'raw/' + Path(fp).name
    try: txt = '\n'.join(p.extract_text() or '' for p in pypdf.PdfReader(fp).pages)
    except Exception as e: print('PDF-ERR', fp, e); continue
    kind = Path(fp).name.split('-')[0]
    for line in txt.splitlines():
        m = PN.search(line)
        if not m: continue
        n, rest = m.groups(); t = rest.split()
        j = next((i for i, w in enumerate(t) if i >= 2 and w.upper() in SUF), None)
        if j is None or not re.match(r'^\d+[A-Z]?$', t[0]): rows.append({'permit': n, 'addr': None, 'raw': rest[:120], 'kind': kind, 'file': rel}); continue
        k = j + 1
        if k < len(t) and t[k].upper() in DIR: k += 1
        addr = ' '.join(t[:k]).upper()
        dates = DATE.findall(rest)
        desc = rest[len(' '.join(t[:k])):].strip()
        rows.append({'permit': n, 'addr': addr, 'desc': DATE.split(desc)[0].strip()[:100], 'applied': dates[0] if dates else None, 'issued': dates[1] if len(dates) > 1 else None,
                     'kind': kind, 'file': rel, 'source_url': rec.get(rel, {}).get('final_url'), 'sha256': rec.get(rel, {}).get('sha256')})
with open(OUT / 'work/report-permits.ndjson', 'w') as f:
    for r in rows: f.write(json.dumps(r) + '\n')
# novelty vs held Cary permits, and gap hits by exact address key
held = set()
for l in open(W / 'track-e/gap-v9/round2/cary/work/variants.ndjson'): held.add(json.loads(l)['permit'])
full = C.defaultdict(set); cidinfo = {}
for c in csv.DictReader(open(W / 'track-d/work/county_keys.csv')):
    if c['k_full']: full[c['k_full']].add(c['property_cid'])
T = {r['property_cid']: r for r in csv.DictReader(open(W / 'track-e/gap-v11/cary-no-permit.csv'))}
st = C.Counter(); hits = C.defaultdict(set); hitrows = []
uniq = {}
for r in rows: uniq.setdefault(r['permit'], r)
for n, r in uniq.items():
    st['permits'] += 1; st['held_already' if n in held else 'novel'] += 1
    if n in held or not r['addr']: continue
    kf = addr_key(r['addr'])[0]; cs = full.get(kf, set())
    if not cs: st['novel_addr_no_match'] += 1; continue
    if len(cs) > 1: st['novel_addr_multi_property'] += 1; continue
    c = next(iter(cs))
    if c in T: st['novel_addr_unique_gap'] += 1; hits[T[c]['segment']].add(c); hitrows.append({**r, 'property_cid': c, 'segment': T[c]['segment'], 'year_built': T[c]['year_built']})
    else: st['novel_addr_unique_covered'] += 1
with open(OUT / 'work/report-gap-hits.ndjson', 'w') as f:
    for r in hitrows: f.write(json.dumps(r) + '\n')
res = {'files': len(glob.glob(str(OUT / 'raw/reports/raw/*.pdf'))), 'rows': len(rows), 'stats': dict(st), 'gap_properties_hit_by_segment': {k: len(v) for k, v in hits.items()},
       'gap_properties_hit_total': len(set().union(*hits.values())) if hits else 0, 'by_kind': dict(C.Counter(r['kind'] for r in uniq.values())),
       'hit_year_built': dict(C.Counter(r['year_built'] for r in hitrows))}
json.dump(res, open(OUT / 'work/report-stats.json', 'w'), indent=1); print(json.dumps(res, indent=1))
