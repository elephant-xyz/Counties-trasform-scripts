#!/usr/bin/env python3
import os
"""Garner gap after v11: for every target in gap-v11/garner-no-permit.csv, look in EVERY held source for a record on its PIN
or its (normalised) address, and record why none reached it. Report-only; reads local files; no requests.
Writes gap-v11/garner/work/trace.ndjson (one line per target) and work/trace-summary.json.
"""
import csv, gzip, json, glob, re, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']); TB = W / 'track-b'; OUT = W / 'track-e/gap-v11/garner'; R2 = W / 'track-e/gap-v9/round2/garner'
(OUT / 'work').mkdir(exist_ok=True)
ns = {}; exec(compile((R2 / 'scripts/link-normalized.py').read_text().split('\ndef main')[0], 'ln', 'exec'), ns)
addr_key, normalise, load_index = ns['addr_key'], ns['normalise'], ns['load_index']
full, loose, names, prop = load_index()

T = [r for r in csv.DictReader(open(W / 'track-e/gap-v11/garner-no-permit.csv'))]
tpin = C.defaultdict(list)
for t in T: tpin[t['pin']].append(t)

def lk(a):
    t, used = normalise(a, names); kf, kl, u = addr_key(t)
    if kl: kl = ' '.join([kl.split()[0].lstrip('0') or '0'] + kl.split()[1:])
    if kf: kf = ' '.join([kf.split()[0].lstrip('0') or '0'] + kf.split()[1:])
    return kf, kl, u, used

# v11 coverage: properties with any permit, and which (source,id) went where
covered = set(); pin_cov = C.Counter(); where = C.defaultdict(set)
for l in open(TB / 'work/full-v11/manifest.ndjson'):
    r = json.loads(l)
    if r['new_permits'] or r['published_permit_cids']: covered.add(r['property_cid']); pin_cov[r['pin']] += 1
    for p in r['linked_permits']: where[(p['source'], str(p['id']))].add((r['pin'], r['property_cid'], p['method']))
assert not any(t['property_cid'] in covered for t in T), 'a target is covered in v11'

hits = C.defaultdict(list)   # property_cid -> [hit]
def add_addr(src, num, addr, pin, extra):
    kf, kl, u, used = lk(addr)
    if not kl: return
    for t in akey.get(kl, []):
        hits[t['property_cid']].append(dict(src=src, num=num, by='address', addr=addr, src_pin=pin, full_key_same=(kf == t['_kf']), unit=u, norm=used, **extra))
def add_pin(src, num, pin, addr, extra):
    for t in tpin.get(pin, []):
        hits[t['property_cid']].append(dict(src=src, num=num, by='pin', addr=addr, src_pin=pin, **extra))
akey = C.defaultdict(list)
for t in T:
    kf, kl, u, _ = lk(t['address']); t['_kf'], t['_kl'], t['_u'] = kf, kl, u; akey[kl].append(t)

# 1 Garner SmartGov (manual export): every printed row
gw = {json.loads(l)['number']: json.loads(l) for l in open(TB / 'garner/permits.ndjson')}
gs = {}
for l in open(TB / 'garner/skipped.ndjson'):
    x = json.loads(l); gs.setdefault(x['number'], x)
n = C.Counter()
for l in open(TB / 'garner/rows.ndjson'):
    r = json.loads(l); n['garner'] += 1
    a = ' '.join((r.get('addr') or [])[:-1]) if r.get('addr') else None
    st = 'written:' + gw[r['number']]['pin'] if r['number'] in gw else 'skipped:' + (gs.get(r['number'], {}).get('reason', '?') + ':' + gs.get(r['number'], {}).get('cls', ''))
    add_addr('garner_smartgov', r['number'], a, None, dict(case_type=r.get('case_type'), status=r.get('status'), issued=(r.get('dates') or {}).get('issued'), fate=st))
# 2 Wake County BuildingPermits layer (PIN + point; the county's own jurisdiction rows)
with gzip.open(TB / 'src/wake-county/rows.ndjson.gz', 'rt') as f:
    for l in f:
        a = json.loads(l)['attributes']; n['wake_layer'] += 1
        add_pin('wake_county_layer', a['PERMIT_NUMBER'], (a['PIN'] or '').strip(), a.get('MAILING_ADDRESS'), dict(district=a.get('DISTRICT'), type=a.get('PERMIT_TYPE')))
        add_addr('wake_county_layer', a['PERMIT_NUMBER'], a.get('MAILING_ADDRESS'), (a['PIN'] or '').strip(), dict(district=a.get('DISTRICT'), type=a.get('PERMIT_TYPE'), note='MAILING_ADDRESS field'))
# 3/4 EnerGov portals (county full search pages + street runs; Raleigh city portal pages)
def portal(src, pages, extra_files=()):
    seen = set()
    def one(e):
        num = e.get('CaseNumber')
        if not num or num in seen: return
        seen.add(num); n[src] += 1
        ad = (e.get('Address') or {}); addr = re.sub(r'\s+', ' ', ' '.join(filter(None, [ad.get('AddressLine1'), ad.get('PreDirection'), ad.get('AddressLine2'), ad.get('StreetTypeName'), ad.get('PostDirection')]))).strip() or e.get('AddressDisplay')
        pin = (e.get('MainParcel') or '').strip()
        ex = dict(case_type=e.get('CaseType'), status=e.get('CaseStatus'), issued=(e.get('IssueDate') or '')[:10] or None, city=ad.get('City'), zip=ad.get('PostalCode'))
        if pin: add_pin(src, num, pin, addr, ex)
        add_addr(src, num, addr, pin or None, ex)
    for p in sorted(glob.glob(str(pages) + '/*.json.gz')):
        try: d = json.load(gzip.open(p))
        except Exception: continue
        for e in ((d.get('Result') or {}).get('EntityResults') or []): one(e)
    for fpath in extra_files:
        if Path(fpath).exists():
            for l in open(fpath):
                try: e = json.loads(l)
                except Exception: continue
                one(e)
portal('county_portal', TB / 'energov/full-run/client/pages', [TB / 'energov/streets-run/permits.ndjson', TB / 'energov/ec2-run/permits.ndjson', TB / 'energov/ec2-run2/streets-run/permits.ndjson', TB / 'energov/browser-run/permits-browser.ndjson'])
portal('raleigh_portal', TB / 'energov-raleigh/full-run/client/pages')
# 5 Raleigh trade layer
with gzip.open(TB / 'src/raleigh-trade/rows.ndjson.gz', 'rt') as f:
    for l in f:
        a = json.loads(l)['attributes']; n['raleigh_trade'] += 1
        num = a.get('permitnum')
        add_pin('raleigh_trade', num, (a.get('pin') or '').strip(), a.get('originaladdressfull'), dict(issued=a.get('issueddate')))
        add_addr('raleigh_trade', num, a.get('originaladdressfull'), (a.get('pin') or '').strip(), dict(issued=a.get('issueddate')))
# 6 WellSeptic (round 2 target hits) and 7 round-2 normalised re-link candidates (P3/P4)
for l in open(R2 / 'wellseptic-target-hits.ndjson'):
    x = json.loads(l)
    for t in tpin.get(str(x.get('pin') or x.get('PIN') or ''), []): hits[t['property_cid']].append(dict(src='wellseptic', by='pin', rec=x))
cand = C.defaultdict(list)
for l in open(R2 / 'link-candidates.ndjson'):
    x = json.loads(l)
    for pc in x.get('target_property_cids') or []: cand[pc].append(x)

def fate(h):
    """Why this held record does not reach the target under the rules used in v11."""
    s = h['src']; key = {'garner_smartgov': 'garner', 'county_portal': 'wake_county_portal', 'raleigh_portal': 'raleigh_portal', 'raleigh_trade': 'raleigh_trade', 'wake_county_layer': 'wake_county'}.get(s, s)
    w = where.get((key, str(h.get('num'))))
    return sorted({p for p, _, _ in w}) if w else []

out = []; summ = C.Counter(); seg = C.defaultdict(C.Counter)
for t in T:
    pc = t['property_cid']; hs = hits.get(pc, [])
    for h in hs: h['v11_linked_pins'] = fate(h)
    rec = dict(pin=t['pin'], property_cid=pc, address=t['address'], segment=t['segment'], year_built=t['year_built'], property_type=t['property_type'],
               pin_has_other_covered_property=pin_cov.get(t['pin'], 0), round2_candidates=[c['number'] for c in cand.get(pc, [])],
               round2_flags=sorted({f for c in cand.get(pc, []) for f in (c.get('flags') or [])}), hits=hs)
    out.append(rec)
with open(OUT / 'work/trace.ndjson', 'w') as f:
    for r in out: f.write(json.dumps(r, default=str) + '\n')
print(json.dumps(dict(source_rows=n), indent=1))
