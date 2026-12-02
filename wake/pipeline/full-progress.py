#!/usr/bin/env python3
"""Progress of the county-portal full search (energov-full.py)."""
import json, time, subprocess
from pathlib import Path
E = Path(__file__).resolve().parent.parent / 'energov'
run = subprocess.run(['pgrep', '-f', 'scripts/energov-full.py'], capture_output=True).returncode == 0
d = [json.loads(l) for l in open(E / 'full-run/tokens-done.ndjson')]
r = [json.loads(l) for l in open(E / 'full-run/client/receipts.ndjson')]
u = set()
for l in open(E / 'full-run/permits.ndjson'): u.add(json.loads(l).get('CaseNumber'))
have = set()
for f in ['streets-run/permits.ndjson', 'ec2-run/permits.ndjson', 'ec2-run2/streets-run/permits.ndjson']:
    for l in open(E / f): have.add(json.loads(l).get('CaseNumber'))
st = {}
for x in r: st[x['status']] = st.get(x['status'], 0) + 1
recent = [x for x in r if x['fetched_at'] >= time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() - 3600))]
left = max(0, 2150 - len(d)); rate = max(len(recent), 1) * (300 / 320)  # allow for the 20-min rest per 300
rps = len(r) / max(len(d), 1)
eta = time.strftime('%H:%M UTC', time.gmtime(time.time() + left * min(rps, 1.4) / rate * 3600))
log = [l.strip() for l in open(E.parent / 'logs/energov-full.log') if not l.startswith('{')][-3:]
print(f"{time.strftime('%H:%M UTC', time.gmtime())} | running={run} | slices {len(d)}/~2150 | requests {len(r)} last hour {len(recent)} | statuses {st}")
print(f"unique permits {len(u):,} | new vs earlier portal runs {len(u - have):,} | ETA ~{eta}")
print('log:', log)

# ---- property impact (estimate, same rules as energov-build.py: skip non-improvement types; link MainParcel PIN, else strict unique address) ----
import csv, re, importlib.util as IU, collections as C
TB = E.parent; TD = TB.parent / 'track-d'; TE = TB.parent / 'track-e'
spec = IU.spec_from_file_location('eb_src', TB / 'scripts/energov-build.py')
src = (TB / 'scripts/energov-build.py').read_text()
ns = {'__file__': str(TB / 'scripts/energov-build.py')}; exec(compile(src.split('\nexisting = ')[0], 'energov-build-head', 'exec'), ns)  # TYPE/SKIP/addr_key definitions only
SKIP = ns['SKIP']; addr_key = ns['addr_key']
existing = set(x.strip() for x in open(TB / 'work/progress-cache/v8-permit-numbers.txt'))
parcels = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
covered = set(json.loads(l)['pin'] for l in open(TB / 'work/full-v8/manifest.ndjson'))
props_per_pin = C.Counter(); full = C.defaultdict(set); loose = C.defaultdict(set); pin_props = C.defaultdict(set)
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        props_per_pin[c['pin']] += 1
        if c['k_full']: full[c['k_full']].add((c['pin'], c['property_cid'])); loose[c['k_loose']].add((c['pin'], c['property_cid']))
def link(r):
    pin = (r.get('MainParcel') or '').strip()
    if re.fullmatch(r'\d{10}', pin) and pin in parcels: return pin
    street = ' '.join((r.get('AddressDisplay') or '').split()); kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0].lstrip('0') == '': return None
    kf = ' '.join([kf.split()[0].lstrip('0')] + kf.split()[1:]); kl = ' '.join([kl.split()[0].lstrip('0')] + kl.split()[1:])
    cand = full.get(kf) or loose.get(kl) or set(); pins = {p for p, _ in cand}
    return next(iter(pins)) if len(pins) == 1 and next(iter(pins)) in parcels else None
def new_pins(files):
    seen = set(); pins = set(); n_new = 0
    for fp in files:
        for l in open(fp):
            r = json.loads(l); n = (r.get('CaseNumber') or '').strip()
            if not n or n in seen or n in existing: continue
            seen.add(n)
            if SKIP.search(r.get('CaseType') or ''): continue
            p = link(r)
            if p: n_new += 1; pins.add(p)
    return n_new, pins
TOTAL = 458159; BASE = sum(1 for _ in open(TB / 'work/full-v8/manifest.ndjson'))  # properties with a permit in v8 (307,076); a new permit attaches to one property
fs_n, fs_pins = new_pins([E / 'full-run/permits.ndjson'])
fs_props = len(fs_pins - covered)
r2_n, r2_pins = new_pins([E / 'ec2-run2/streets-run/permits.ndjson'])
arch_pins = set()
for s in ['cary_archive', 'cary_inspections', 'morrisville']:
    for l in open(TE / f'v9/candidates-{s}.ndjson'): arch_pins.add(json.loads(l)['pin'])
for l in open(TB / 'holly-springs-v9/candidates.ndjson'): arch_pins.add(json.loads(l)['pin'])  # Dec 2023-Nov 2024 monthly files
all_new = (fs_pins | r2_pins | arch_pins) - covered; all_props = len(all_new)
print(f"full search: {fs_n:,} new linkable permits -> {fs_props:,} properties get their FIRST permit (+{100*fs_props/TOTAL:.2f} pts)")
print(f"v9 so far (full search + EC2 run 2 + Cary/Morrisville + Holly Springs Dec23-Nov24): +{all_props:,} properties -> {100*BASE/TOTAL:.1f}% -> {100*(BASE+all_props)/TOTAL:.1f}%")
