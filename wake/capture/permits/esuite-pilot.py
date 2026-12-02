#!/usr/bin/env python3
"""eSuite Public Search pilot (Apex, Fuquay-Varina): harvest a few permit types completely by number slicing, to measure
the cost of a full harvest and prove there are no gaps or overlaps. Search rows only (number, type, status, address);
never opens permit detail pages.

The permitNumber field is a CONTAINS filter and "Permits found" is capped (Apex 50, Fuquay-Varina 100). Slicing:
  node(token): search token; keep rows whose number STARTS WITH token.
    found < cap  -> leaf: read every row (pages of 50).
    found == cap -> internal: split into token + c for c in ALPHABET (1 request, rows not read).
  Every number starts with some leaf token (complete by construction); leaf tokens are prefix-free (no overlaps).
Usage: esuite-pilot.py <site> <out-dir> <base-url> <cap> <type_id[,type_id...]> [--budget 900]
"""
import json, sys, time, importlib.util
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('es', HERE / 'apex-esuite.py'); es = importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
ALPHABET = '0123456789-'

site, out, base, cap, types = sys.argv[1], Path(sys.argv[2]), sys.argv[3], int(sys.argv[4]), sys.argv[5].split(',')
budget = int(sys.argv[sys.argv.index('--budget') + 1]) if '--budget' in sys.argv else 900
# v2 roots: new-format years 'YYYY-' (the dash anchors the contains filter, so it acts as a prefix) and, with --old,
# old-format two-digit year tokens (YY + sequence, no dash). A slice keeps a row only if its number starts with the token
# (and, for old tokens, has no dash). Any permit number seen in any slice but kept by none is reported as a gap.
OLD = '--old' in sys.argv
ROOTS = [f'{y}-' for y in range(1995, 2027)] + ([f'{y % 100:02d}' for y in range(1990, 2016)] if OLD else [])
out.mkdir(parents=True, exist_ok=True)
c = es.Client(out, base=base)
log = open(out / 'slices.ndjson', 'a'); summary = {}
t0 = time.time(); start_n = c.n
try:
    for tid in types:
        st = {'type_id': tid, 'requests': 0, 'internal_slices': 0, 'leaf_slices': 0, 'permits': 0, 'complete': True, 'non_digit_start': 0}
        rows, leaves, stack, seen = {}, [], list(ROOTS), {}
        while stack:
            if c.n - start_n >= budget: st['complete'] = False; st['stopped'] = f'request budget {budget} reached'; break
            tok = stack.pop(0)
            n0 = c.n
            first = c.get(c.url(tok, tid)); p = es.Client.parse(first); found = p['found'] or 0
            if found >= cap:
                st['internal_slices'] += 1; st['requests'] += c.n - n0
                log.write(json.dumps({'type_id': tid, 'token': tok, 'found': found, 'kind': 'internal'}) + '\n')
                stack.extend(tok + ch for ch in '0123456789')
                continue
            r = c.search(tok, tid) if found > len(p['rows']) else {'found': found, 'rows': p['rows'], 'requests': 0}
            st['requests'] += c.n - n0
            for x in r['rows']: seen[x['number']] = x
            kept = [x for x in r['rows'] if (x['number'] or '').startswith(tok) and ('-' in tok or '-' not in (x['number'] or ''))]
            if tok == '': st['non_digit_start'] = sum(1 for x in kept if not (x['number'] or ' ')[0].isdigit())
            for x in kept:
                if x['number'] in rows and rows[x['number']]['leaf'] != tok: st.setdefault('overlaps', []).append(x['number'])
                rows[x['number']] = {**x, 'leaf': tok, 'type_id': tid}
            leaves.append(tok); st['leaf_slices'] += 1
            log.write(json.dumps({'type_id': tid, 'token': tok, 'found': found, 'kind': 'leaf', 'rows_read': len(r['rows']), 'kept': len(kept)}) + '\n'); log.flush()
        # leaf tokens must be prefix-free
        st['prefix_free'] = not any(a != b and b.startswith(a) for a in leaves for b in leaves)
        st['permits'] = len(rows)
        same_type = {n for n, x in seen.items() if x.get('type') and rows and x['type'] == next(iter(rows.values()))['type']}
        st['gap_check'] = {'numbers_seen_in_any_slice': len(seen), 'seen_same_type_not_kept': sorted(same_type - set(rows))[:20], 'seen_same_type_not_kept_n': len(same_type - set(rows))}
        years = sorted({(x['number'][:4] if '-' in x['number'] else ('19' if x['number'][:2] > '50' else '20') + x['number'][:2]) for x in rows.values()})
        st['year_range'] = [years[0], years[-1]] if years else None
        st['number_formats'] = {'new YYYY-N': sum('-' in x['number'] for x in rows.values()), 'old YY+seq': sum('-' not in x['number'] for x in rows.values())}
        with open(out / f'rows-{tid}.ndjson', 'w') as f:
            for x in rows.values(): f.write(json.dumps(x) + '\n')
        summary[tid] = st; print(json.dumps(st), flush=True)
        if not st['complete']: break
except es.Stop as e:
    summary['STOP'] = str(e); print('STOP:', e, flush=True)
summary['_total'] = {'requests': c.n - start_n, 'elapsed_s': round(time.time() - t0)}
json.dump(summary, open(out / 'pilot-summary.json', 'w'), indent=1)
print(json.dumps(summary['_total']))
