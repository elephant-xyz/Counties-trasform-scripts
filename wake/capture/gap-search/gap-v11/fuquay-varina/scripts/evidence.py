#!/usr/bin/env python3
import os
"""Offline evidence for every Fuquay-Varina v11 gap property: which held permit rows (any source) name it by PIN, REID or address.
No network. Reads only files already on disk (incl. the running legacy harvest's rows.ndjson, read-only snapshot at start).
Output: work/evidence.ndjson (one line per gap property), work/hits.ndjson (one line per permit row hit), work/summary.json
"""
import csv, json, re, gzip, subprocess, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']) / '.'; TB = W / 'track-b'; TD = W / 'track-d'; G9 = W / 'track-e/gap-v9'; OUT = W / 'track-e/gap-v11/fuquay-varina/work'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), ns); addr_key = ns['key']; SUF = ns['SUF']

gap = list(csv.DictReader(open(W / 'track-e/gap-v11/fuquay-varina-no-permit.csv')))
gpin = C.defaultdict(list); greid = {}; gcid = {g['property_cid']: g for g in gap}

# county address keys (whole county) for the existing eSuite address rule
full, loose, keys_of = C.defaultdict(list), C.defaultdict(list), {}
base = C.defaultdict(set)  # number + street words with the last token dropped (diagnostic only: suffix variants)
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    if c['k_full']:
        e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
        t = c['k_full'].split()
        if len(t) >= 3: base[' '.join(t[:-1])].add(c['property_cid'])
    if c['property_cid'] in gcid: keys_of[c['property_cid']] = (c['k_full'], c['k_loose'], c['unit'])
REAL = {json.loads(l)['property_cid']: json.loads(l).get('REID') for l in open(OUT / 'gap-parcel-attrs.ndjson')}  # real REID from the tax-roll parcel file (gap csv 'reid' is a property key)
for g in gap:
    gpin[g['pin']].append(g['property_cid'])
    if REAL.get(g['property_cid']): greid[REAL[g['property_cid']]] = g['property_cid']
gfull = C.defaultdict(set); gloose = C.defaultdict(set); gbase = C.defaultdict(set)
for cid, (kf, kl, u) in keys_of.items():
    if kf: gfull[kf].add(cid); gloose[kl].add(cid); t = kf.split(); gbase[' '.join(t[:-1]) if len(t) >= 3 else kf].add(cid)


def strip_city(a):
    a = ' '.join((a or '').upper().split()); z = None
    m = re.search(r',?\s*NC\s+(\d{5})(-?\d{4})?$', a)
    if m: z = m.group(1); a = a[:m.start()]
    a = re.sub(r'\s+\d{5}(\d{4})?$', '', a).rstrip(', ')
    a = re.sub(r',?\s*(HOLLY SPRINGS|FUQUAY[ -]VARINA|WAKE FOREST|APEX|RALEIGH|CARY|GARNER|KNIGHTDALE|WENDELL|ROLESVILLE|ZEBULON|MORRISVILLE|WILLOW SPRINGS?|NEW HILL|YOUNGSVILLE|DURHAM|ANGIER)$', '', a)
    return a.rstrip(', '), z


def norm(kf):
    return ' '.join([kf.split()[0].lstrip('0')] + kf.split()[1:]) if kf else kf


def rule(street, z=None):
    """the v11 eSuite address rule (v11-candidates.py addr_match), unchanged"""
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0].lstrip('0') == '': return None, 'no_usable_address', None
    kf, kl = norm(kf), norm(kl)
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match', (kf, kl)
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property'), (kf, kl)
    return None, 'ambiguous_multi_pin', (kf, kl)


T11 = TB / 'work/full-v11/tables/property_improvement/*.parquet'
q = lambda s: subprocess.run(['duckdb', '-csv', '-noheader', '-c', s], capture_output=True, text=True, check=True).stdout.splitlines()
v11ids = set(x.strip('"') for x in q(f"select distinct request_identifier from read_parquet('{T11}')"))
v11nums = set(x.strip('"') for x in q(f"select distinct permit_number from read_parquet('{T11}')"))


def rows():
    for l in open(TB / 'fuquay/harvest/rows.ndjson'):
        r = json.loads(l); yield dict(src='esuite_modern', number=r['number'], did=r.get('detail_id'), type=r.get('type'), status=r.get('status'), addr=r.get('address'))
    for l in open(G9 / 'fuquay-varina/parsed/esuite-dropped-duplicates.ndjson'):
        r = json.loads(l); yield dict(src='esuite_recovered_D29', number=r['permit_number'], did=r.get('detail_id'), type=r.get('permit_type'), status=r.get('status'), addr=r.get('address'))
    for l in open(G9 / 'fuquay-varina/parsed/esuite-legacy.ndjson'):
        r = json.loads(l); yield dict(src='esuite_legacy_v9', number=r.get('permit_number') or r.get('number'), did=r.get('detail_id'), type=r.get('permit_type') or r.get('type'), status=r.get('status'), addr=r.get('address'))
    for l in open(SNAP):
        try: r = json.loads(l)
        except Exception: continue
        yield dict(src='esuite_legacy_harvest', number=r['number'], did=r.get('detail_id'), type=r.get('type'), status=r.get('status'), addr=r.get('address'), type_id=r.get('type_id'))
    for l in open(G9 / 'holly-springs/esuite/harvest/rows.ndjson'):
        r = json.loads(l); yield dict(src='esuite_holly_springs', number=r['number'], did=r.get('detail_id'), type=r.get('type'), status=r.get('status'), addr=r.get('address'))
    with gzip.open(G9 / 'round2/county-inspected/work/held-county.ndjson.gz', 'rt') as f:
        for l in f:
            r = json.loads(l); yield dict(src='county_' + r['src'], number=r['number'], did=r.get('case_id'), type=r.get('case_type'), status=r.get('status'), addr=r.get('addr'), zip=r.get('zip'), pin=r.get('pin'), issued=r.get('issued'), file=r['file'])
    for p in sorted((G9 / 'round2/county-inspected/sources/wake-tax-permit-report-wayback/parsed').glob('*/Raw_Data.csv')):
        with open(p, newline='', encoding='utf-8', errors='replace') as f:
            rd = csv.reader(f); next(rd); h = next(rd)
            for x in rd:
                d = dict(zip(h, x)); yield dict(src='wake_tax_permit_report_archive_P18', number=d.get('PERMIT_NUMBER'), type=f"{d.get('PERMIT_TYPE')} {d.get('CONSTRUCTION_TYPE')}", status=d.get('PERMIT_STATUS'), addr=d.get('LOCATION_ADDRESS'), reid=d.get('PARCEL_NUM'), juris=d.get('PLANNING_JURISDICTION'), file=p.parent.name)
    for name in ('wake-wellseptic-septic', 'wake-wellseptic-wells'):
        for l in open(G9 / f'round2/county-inspected/sources/{name}/features.ndjson'):
            a = json.loads(l)['attributes']; yield dict(src=name, number=a.get('PERMIT_NUMBER'), type=name.split('-')[-1], pin=a.get('PIN_NUM'))


import shutil
SNAP = OUT / 'legacy-harvest-rows.snapshot.ndjson'; shutil.copyfile(G9 / 'fuquay-varina/legacy-harvest/rows.ndjson', SNAP)
hits = C.defaultdict(list); n = C.Counter(); out = open(OUT / 'hits.ndjson', 'w')
for r in rows():
    n[r['src']] += 1; found = set(); how = {}
    p = (r.get('pin') or '').strip()
    if p in gpin:
        for cid in gpin[p]: found.add(cid); how[cid] = 'pin'
    if r.get('reid') and r['reid'].zfill(7) in greid:
        cid = greid[r['reid'].zfill(7)]; found.add(cid); how.setdefault(cid, 'reid')
    street, z = strip_city(r.get('addr'))
    if r.get('zip'): z = z or r['zip']
    if street:
        kf, kl, u = addr_key(street)
        if kf:
            kf, kl = norm(kf), norm(kl); t = kf.split(); bk = ' '.join(t[:-1]) if len(t) >= 3 else kf
            for cid in gfull.get(kf, ()): found.add(cid); how.setdefault(cid, 'addr_full')
            for cid in gloose.get(kl, ()): found.add(cid); how.setdefault(cid, 'addr_loose')
            for cid in gbase.get(bk, ()): found.add(cid); how.setdefault(cid, 'addr_variant_suffix')
            for cid in gbase.get(kf, ()): found.add(cid); how.setdefault(cid, 'addr_variant_suffix')
    if not found: continue
    rp, rcls, rk = rule(street, z) if street else (None, 'no_usable_address', None)
    rid = f"{r['number']}|{r['did']}" if r.get('did') and r['src'].startswith('esuite') else r['number']
    in_v11 = rid in v11ids or (not r['src'].startswith('esuite') and r['number'] in v11nums)
    for cid in found:
        h = dict(property_cid=cid, gap_pin=gcid[cid]['pin'], how=how[cid], rule_pin=rp, rule_class=rcls, in_v11=in_v11, request_identifier=rid, **{k: v for k, v in r.items() if k not in ('did',)})
        hits[cid].append(h); out.write(json.dumps(h) + '\n')
out.close()
with open(OUT / 'evidence.ndjson', 'w') as f:
    for g in gap:
        f.write(json.dumps({**g, 'keys': keys_of.get(g['property_cid']), 'n_hits': len(hits[g['property_cid']]), 'hit_srcs': dict(C.Counter((h['src'], h['how']) for h in hits[g['property_cid']]).most_common()) and {f'{a}:{b}': c for (a, b), c in C.Counter((h['src'], h['how']) for h in hits[g['property_cid']]).items()}}) + '\n')
json.dump({'rows_read': n, 'gap': len(gap), 'with_any_hit': sum(1 for g in gap if hits[g['property_cid']])}, open(OUT / 'summary.json', 'w'), indent=1)
print(json.dumps({'rows_read': n, 'with_any_hit': sum(1 for g in gap if hits[g['property_cid']])}, indent=1))
