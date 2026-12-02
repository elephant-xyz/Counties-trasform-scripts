#!/usr/bin/env python3
"""Older Holly Springs monthly "Permits Issued" reports (Dec 2023-Nov 2024, found 2026-11-28) for permits v9; dedupe against v8.
Input: track-b/holly-springs/parsed/rows.ndjson (xlsx2ndjson.py, file_id = DocumentCenter id), SOURCES.md (URL per file),
the published v4 permit numbers (work/full-v8/tables/property_improvement). Output (track-b/holly-springs/):
  candidates.ndjson  one line per permit number to write: {number, file_id, url, pin, method}
  skipped.ndjson, hs-older-report.json
Rules: one permit per number; it cites the EARLIEST file that lists it (every field comes from that file's rows, as the
existing source); dedupe on permit number against every permit already in v4 (all sources); no PIN in these files, so
link by address under the Holly Springs strict rule (full key, loose key fallback, ZIP narrows; exactly one property or
one PIN shared by a condo complex; PIN must be a published county parcel). Mapping to the lexicon is done in transform.mjs
by the existing hollySprings() mapper, unchanged.
"""
import csv, json, re, subprocess, collections as C
from pathlib import Path

TB = Path(__file__).resolve().parent.parent; H = TB / 'holly-springs-v9'; TD = TB.parent / 'track-d'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']

src = {}
for l in open(H / 'SOURCES.md'):
    m = re.match(r'\| hs-\S+doc(\d+)\.xlsx \| (\S+) \| (\S+) \|', l)
    if m: src[int(m.group(1))] = {'month': m.group(2), 'url': m.group(3)}

v4 = set(subprocess.run(['duckdb', '-noheader', '-list', '-c', f"select distinct permit_number from read_parquet('{TB}/work/full-v8/tables/property_improvement/*.parquet')"],
                        capture_output=True, text=True, check=True).stdout.split('\n')) - {''}
v4_hs = set(subprocess.run(['duckdb', '-noheader', '-list', '-c', f"select distinct permit_number from read_parquet('{TB}/work/full-v8/tables/property_improvement/*.parquet') where source_http_request like '%hollyspringsnc%'"],
                           capture_output=True, text=True, check=True).stdout.split('\n')) - {''}

published = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
full, loose = C.defaultdict(list), C.defaultdict(list)
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)


def split(a):
    a = ' '.join((a or '').upper().split()); z = None
    m = re.search(r',?\s*NC\s+(\d{5})(?:-\d{4})?$', a)
    if m: z = m.group(1); a = a[:m.start()].rstrip(', ')
    a = re.sub(r',\s*(HOLLY SPRINGS|FUQUAY[ -]VARINA|APEX|NEW HILL|WILLOW SPRINGS?|RALEIGH|CARY)$', '', a)
    return a or None, z


def match(street, z):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, 'no_usable_address', None
    cand, how = full.get(kf), 'full'
    if not cand: cand, how = loose.get(kl), 'loose'
    if not cand: return None, 'no_match', None
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property'), how
    return None, 'ambiguous_multi_pin', how


by = C.defaultdict(list)
for l in open(H / 'parsed/rows.ndjson'):
    r = json.loads(l); n = (str(r['row'].get('Permit Number') or '').strip())
    by[n].append(r)
out, skipped, tally, cls_t = [], [], C.Counter(), C.Counter()
for n, rows in by.items():
    if not n: tally['no_permit_number'] += len(rows); continue
    if n in v4:
        tally['already_in_v4_holly_springs' if n in v4_hs else 'already_in_v4_other_source'] += 1; skipped.append({'number': n, 'reason': 'already_in_v4'}); continue
    fid = min(r['file_id'] for r in rows); cited = [r for r in rows if r['file_id'] == fid]
    locs = {str(r['row'].get('Location') or '').strip() for r in cited}
    street, z = split(sorted(locs)[0]) if locs else (None, None)
    if len(locs) > 1: tally['several_addresses_in_cited_file'] += 1; skipped.append({'number': n, 'reason': 'several_addresses', 'locations': sorted(locs)[:3]}); continue
    pin, cls, how = match(street, z); cls_t[cls] += 1
    if not pin: tally['no_single_address_match'] += 1; skipped.append({'number': n, 'reason': 'no_single_address_match', 'cls': cls, 'address': street}); continue
    if pin not in published: tally['linked_pin_not_in_published_county_group'] += 1; continue
    out.append({'number': n, 'file_id': fid, 'url': src[fid]['url'], 'month': src[fid]['month'], 'pin': pin, 'method': f'address only ({cls}, {how} key)', 'address': street,
                'files_listing': sorted({r['file_id'] for r in rows})})
with open(H / 'candidates.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
with open(H / 'skipped.ndjson', 'w') as f:
    for x in skipped: f.write(json.dumps(x) + '\n')
rep = {'rows': sum(len(v) for v in by.values()), 'permit_numbers': len(by), 'candidates_linked': len(out), 'skipped': dict(tally),
       'address_match_of_new_numbers': dict(cls_t), 'match_rate_pct_of_new_numbers': round(100 * len(out) / max(1, sum(cls_t.values())), 1),
       'candidates_by_month': dict(sorted(C.Counter(x['month'] for x in out).items()))}
json.dump(rep, open(H / 'hs-older-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
