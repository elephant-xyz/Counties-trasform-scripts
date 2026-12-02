#!/usr/bin/env python3
import os
"""Build cary/candidates.ndjson (research only):
 A) archived monthly 'Permits Issued' PDFs Jul-Dec 2013 (sf/mf/resadd-2013-*.pdf): permit numbers not held anywhere, exact unique Cary address on a v12 gap property;
 B) archived 1999 'Permit Application Tracking System - Residential' page: exact unique Cary address on a v12 gap property (no permit number).
Run with the scratch venv python (pypdf, duckdb)."""
import json, re, csv, glob, urllib.parse, collections as C
from pathlib import Path
import pypdf, duckdb
W = Path(os.environ['WAKE_WORK_DIR']); S = W / 'track-e/gap-v12/cary'
_src = (W / 'track-d/scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), ns); key, SUF, DIR = ns['key'], ns['SUF'], ns['DIR']
held = {json.loads(l)['permit'] for l in open(W / 'track-e/gap-v9/round2/cary/work/variants.ndjson')}
held |= {json.loads(l)['permit'] for l in open(W / 'track-e/gap-v11/cary/work/report-permits.ndjson')}
held |= {r[0] for r in duckdb.sql(f"select distinct permit_number from '{W}/track-b/work/full-v12/tables/property_improvement/*.parquet'").fetchall()}
full = C.defaultdict(set)
for k in csv.DictReader(open(W / 'track-d/work/county_keys.csv')):
    if k['city'].upper() == 'CARY' and k['k_full']: full[k['k_full']].add(k['property_cid'])
gap = {g['property_cid']: g for g in csv.DictReader(open(S / 'work/gap.csv'))}
rec = {}
for l in open(S / 'receipts.ndjson'):
    r = json.loads(l)
    if r.get('status') == 200 and r.get('file'): rec[r['file']] = r   # last receipt per file wins (files are overwritten)
def wb(url):
    m = re.match(r'https?://web\.archive\.org/web/(\d+)id_/https?://([^/:]+)(?::\d+)?(/.*)', url)
    return f'https://web.archive.org/web/{m.group(1)}id_/{m.group(2)}{urllib.parse.quote(urllib.parse.unquote(m.group(3)), safe="/+")}'
PN = re.compile(r'\b(\d{2}-\d{8})\s+(.*)'); DATE = re.compile(r'\d{1,2}/\d{1,2}/\d{4}')
out = []; st = C.Counter(); seen = set()
for fp in sorted(glob.glob(str(S / 'raw/*-2013-*.pdf'))):
    rel = 'raw/' + Path(fp).name; r0 = rec[rel]; kind = Path(fp).name.split('-')[0]
    txt = '\n'.join(p.extract_text() or '' for p in pypdf.PdfReader(fp).pages)
    for line in txt.splitlines():
        m = PN.search(line)
        if not m: continue
        n, rest = m.groups(); st['permits'] += 1
        if n in held: st['held'] += 1; continue
        if n in seen: st['dup'] += 1; continue
        seen.add(n); st['novel'] += 1
        t = rest.split(); j = next((i for i, w in enumerate(t) if i >= 2 and w.upper() in SUF), None)
        if j is None or not re.match(r'^\d+[A-Z]?$', t[0]): st['no_addr'] += 1; continue
        k = j + 1
        if k < len(t) and t[k].upper() in DIR: k += 1
        addr = ' '.join(t[:k]).upper(); kf = key(addr)[0]; mm = full.get(kf, set())
        if len(mm) != 1: st['ambiguous' if mm else 'no_match'] += 1; continue
        cid = next(iter(mm)); st['novel_unique'] += 1
        if cid not in gap: continue
        st['novel_gap'] += 1; dates = DATE.findall(rest); g = gap[cid]
        out.append(dict(source='cary-archived-monthly-permits-issued-2013h2', permit_number=n, pin=g['pin'], property_cid=cid, address=addr,
            report_kind=kind, description=DATE.split(rest[len(' '.join(t[:k])):].strip())[0].strip()[:100],
            application_date=dates[0] if dates else None, issue_date=dates[1] if len(dates) > 1 else None,
            year_built=g['year_built'], segment=g['segment'], link_method='exact unique address (addrkey k_full, Cary), as D39',
            source_http_request={'method': 'GET', 'url': wb(r0['url'])}, file=rel, sha256=r0['sha256'], line=line.strip()[:200]))
# B) 1999 tracking page
r0 = rec['raw/wb-pa090699.html']
for l in open(S / 'work/pats-1999.ndjson'):
    p = json.loads(l)
    if not p.get('gap'): continue
    g = gap[p['property_cid']]
    out.append(dict(source='cary-archived-1999-permit-application-tracking-residential', permit_number=None, pin=g['pin'], property_cid=p['property_cid'],
        address=p['address'], subdivision=p['subdivision'], lot=p['lot'], status='applied' + (' (approved)' if p['approved'] else ''),
        application_date=p['requested'], plat_recorded_date=p['recorded'], approval_date=p['approved'] or None, co_date=p['co'] or None,
        tracking_line=p['line'], year_built=g['year_built'], segment=g['segment'], link_method='exact unique address (addrkey k_full, Cary); no permit number in source',
        source_http_request={'method': 'GET', 'url': wb(r0['url'])}, file='raw/wb-pa090699.html', sha256=r0['sha256']))
with open(S / 'candidates.ndjson', 'w') as f:
    for o in out: f.write(json.dumps(o) + '\n')
A = [o for o in out if o['permit_number']]; B = [o for o in out if not o['permit_number']]
print('A', dict(st), 'permits', len(A), 'props', len({o['property_cid'] for o in A}), C.Counter(o['report_kind'] for o in A))
print('A year_built', sorted(C.Counter(o['year_built'] for o in A).items()))
print('B rows', len(B), 'props', len({o['property_cid'] for o in B}), 'overlap A/B', len({o['property_cid'] for o in A} & {o['property_cid'] for o in B}))
