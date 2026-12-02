#!/usr/bin/env python3
"""[Holly Springs copy 2026-11-28: adds --roots, gap 2.5 s] eSuite Public Search FULL harvest (all permit types at once), approved 2026-11-27 after the pilot.
Search rows only (number, type, status, address); never opens permit detail pages (login). 1 request / 2 s per site;
stops on HTTP 403/429, a CAPTCHA or a login page (apex-esuite.py Client).

permitNumber is a CONTAINS filter; "Permits found" is capped (Apex 50, Fuquay-Varina / Wake Forest 100). Slicing:
  roots: 'YYYY-' for 1995..2026 (the dash anchors the filter) and, with --old, two-digit year tokens for old 'YY+seq' numbers.
  node(token): found >= cap -> internal, split into token+digit; else leaf: read every row, keep rows whose number starts
  with the token (old tokens: numbers without a dash).
Resumable: slices.ndjson records every internal/leaf token; kept rows are appended per leaf to rows.ndjson. On restart,
finished leaves are skipped and internal tokens are expanded without a request.
Final check: every permit number seen in any slice must be kept by some leaf (gap = seen - kept).
Usage: esuite-harvest.py <site> <out-dir> <base-url> <cap> [--old]
"""
import json, sys, time, importlib.util
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('es', HERE / 'apex-esuite.py'); es = importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
site, out, base, cap = sys.argv[1], Path(sys.argv[2]), sys.argv[3], int(sys.argv[4]); OLD = '--old' in sys.argv
out.mkdir(parents=True, exist_ok=True)
ROOTS = [f'{y}-' for y in range(1995, 2027)] + ([f'{y % 100:02d}' for y in range(1990, 2016)] if OLD else [])
if '--roots' in sys.argv:  # Holly Springs copy: explicit comma-separated roots
    ROOTS = sys.argv[sys.argv.index('--roots') + 1].split(',')
elif '--newest-first' in sys.argv:  # user request 2026-11-27: harvest recent years first (resume keeps finished slices)
    ROOTS = [f'{y}-' for y in range(2026, 1994, -1)] + ([f'{y % 100:02d}' for y in range(2015, 1989, -1)] if OLD else [])
RK = lambda x: (x['number'], x['type'], x.get('detail_id'), x['address'])  # HS: numbers repeat across types
internal, leaves = set(), set()
if (out / 'slices.ndjson').exists():
    for l in open(out / 'slices.ndjson'):
        x = json.loads(l); (internal if x['kind'] == 'internal' else leaves).add(x['token'])
kept = {}
if (out / 'rows.ndjson').exists():
    for l in open(out / 'rows.ndjson'): x = json.loads(l); kept[RK(x)] = x
seen = set(kept)
c = es.Client(out, gap=2.5, base=base); log = open(out / 'slices.ndjson', 'a'); rows_f = open(out / 'rows.ndjson', 'a')
t0 = time.time(); n0 = c.n; stack = list(ROOTS); status = 'complete'
print(json.dumps({'site': site, 'resume_internal': len(internal), 'resume_leaves': len(leaves), 'resume_rows': len(kept)}), flush=True)
try:
    while stack:
        tok = stack.pop(0)
        if tok in leaves: continue
        if tok in internal: stack[0:0] = [tok + d for d in '0123456789']; continue
        try:
            s = c.get(c.url(tok, '-1')); p = es.Client.parse(s); found = p['found'] or 0
        except es.Stop as e:
            # a persistent SERVER error (5xx) on one slice: split it into narrower slices; at max length record a gap leaf.
            # Refusals (403/429/CAPTCHA/login) and network failures still stop the harvest.
            if 'HTTP 5' not in str(e): raise
            if len(tok) < 13:
                internal.add(tok); log.write(json.dumps({'token': tok, 'found': None, 'kind': 'internal', 'split_on_server_error': str(e)[:120]}) + '\n'); log.flush()
                stack[0:0] = [tok + d for d in '0123456789']; continue
            leaves.add(tok); log.write(json.dumps({'token': tok, 'found': None, 'kind': 'leaf', 'rows_read': 0, 'kept': 0, 'gap_server_error': str(e)[:120]}) + '\n'); log.flush(); continue
        if found >= cap:
            internal.add(tok); log.write(json.dumps({'token': tok, 'found': found, 'kind': 'internal'}) + '\n'); log.flush()
            stack[0:0] = [tok + d for d in '0123456789']; continue
        r = c.search(tok, '-1') if found > len(p['rows']) else {'rows': p['rows']}
        k = 0
        for x in r['rows']:
            num = x['number'] or ''; key = RK(x); seen.add(key)
            if num.startswith(tok) and ('-' in tok or '-' not in num) and key not in kept:
                x = {**x, 'leaf': tok}; kept[key] = x; rows_f.write(json.dumps(x) + '\n'); k += 1
        rows_f.flush(); leaves.add(tok)
        log.write(json.dumps({'token': tok, 'found': found, 'kind': 'leaf', 'rows_read': len(r['rows']), 'kept': k}) + '\n'); log.flush()
        if len(leaves) % 50 == 0: print(json.dumps({'leaves': len(leaves), 'internal': len(internal), 'permits': len(kept), 'requests_this_run': c.n - n0, 'elapsed_s': round(time.time() - t0)}), flush=True)
except es.Stop as e:
    status = f'STOPPED: {e}'
gap = sorted(str(k) for k in seen - set(kept) if k[0])
null_number_rows = sum(1 for k in seen if not k[0])
summ = {'site': site, 'status': status, 'permits': len(kept), 'leaves': len(leaves), 'internal': len(internal), 'requests_this_run': c.n - n0,
        'requests_total': c.n, 'elapsed_s_this_run': round(time.time() - t0), 'seen_not_kept': len(gap), 'rows_without_number': null_number_rows, 'seen_not_kept_sample': gap[:20],
        'prefix_free': not any(a != b and b.startswith(a) for a in leaves for b in leaves) if len(leaves) < 20000 else 'skipped'}
json.dump(summ, open(out / 'harvest-summary.json', 'w'), indent=1); print(json.dumps(summ), flush=True)
