#!/usr/bin/env python3
import os
"""Parse archived Cary monthly report PDFs (args: files under cary/raw) with the v11 line rule; report novelty vs held Cary permits and v12 gap hits."""
import sys, json, re, csv, collections as C
from pathlib import Path
import pypdf
W = Path(os.environ['WAKE_WORK_DIR']); S = W / 'track-e/gap-v12/cary'
_src = (W / 'track-d/scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), ns); key, SUF, DIR = ns['key'], ns['SUF'], ns['DIR']
held = {json.loads(l)['permit'] for l in open(W / 'track-e/gap-v9/round2/cary/work/variants.ndjson')}
held |= {json.loads(l)['permit'] for l in open(W / 'track-e/gap-v11/cary/work/report-permits.ndjson')}
import duckdb
held |= {r[0] for r in duckdb.sql("select distinct permit_number from 'track-b/work/full-v12/tables/property_improvement/*.parquet'".replace('track-b', str(W / 'track-b'))).fetchall()}
full = C.defaultdict(set)
for k in csv.DictReader(open(W / 'track-d/work/county_keys.csv')):
    if k['city'].upper() == 'CARY' and k['k_full']: full[k['k_full']].add(k['property_cid'])
gap = {g['property_cid'] for g in csv.DictReader(open(S / 'work/gap.csv'))}
PN = re.compile(r'\b(\d{2}-\d{8})\s+(.*)')
for fp in sys.argv[1:]:
    txt = '\n'.join(p.extract_text() or '' for p in pypdf.PdfReader(fp).pages); st = C.Counter(); pre = C.Counter()
    for line in txt.splitlines():
        m = PN.search(line)
        if not m: continue
        n, rest = m.groups(); st['permits'] += 1; pre[n[:2]] += 1
        if n in held: st['held'] += 1; continue
        st['novel'] += 1; kf = key(rest)[0]; mm = full.get(kf, set())
        if len(mm) == 1: st['novel_unique'] += 1; st['novel_gap'] += next(iter(mm)) in gap
    print(Path(fp).name, dict(st), dict(pre))
