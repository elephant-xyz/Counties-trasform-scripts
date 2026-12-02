#!/usr/bin/env python3
import os
"""Round 2, county-inspected gap: link candidates for permits we ALREADY HOLD (Wake County EnerGov portal rows +
Wake County BuildingPermits layer rows) to the 3,024 gap properties, under existing approved rules only:
  a_pin_current : the source PIN (portal MainParcel / layer PIN) is a current parcel with exactly one property and that
                  property is a gap property, but the permit number is not attached to it in v9.
  a_pin_retired_reid : the source PIN is not a current parcel; the 2019/2023 rolls give the REID(s) that carried that PIN;
                  every such REID maps (r2p, current extract) to the SAME current PIN, which has exactly one property and
                  that property is a gap property.
  b_strict_d9   : address key -> one current PIN (one property) AND the point (layer X/Y; for portal rows the layer
                  point of the same permit number) falls in the smallest containing current polygon with the SAME PIN.
  c_unit_exact  : the permit address (street key + unit) equals exactly one condo/unit property's own address.
No looser rule, no condo sharing. Permits already attached to any property in v9 are not re-linked (reported as
conflicts when the source PIN points at a gap property). Read-only on every input. Output: link-candidates.ndjson + stats.
"""
import csv, json, re, subprocess, collections as C
from pathlib import Path
W = Path(os.environ['WAKE_WORK_DIR']) / '.'; R = W / 'track-e/gap-v9/round2/county-inspected'; WK = R / 'work'; TD = W / 'track-d'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
URL = 'https://wakecountync-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search'
SKIP = re.compile(r'(?i)food|sampling|sample|flood certification|temporary food|tattoo|pool operation|swimming pool operat|lodging|daycare|child care|mosquito|rabies|animal')
def not_pi(ct): return bool(SKIP.search(ct) or ('Wastewater' in ct and 'Repair' not in ct and 'Septic' not in ct and 'Abandon' not in ct and 'Accessory' not in ct and 'Residential' not in ct))

targets = {r['property_cid']: r for r in csv.DictReader(open(W / 'track-e/gap-v9/county-inspected-no-permit.csv'))}
parcels = set(json.loads(l)['parcel_identifier'] for l in open(W / 'track-b/work/published/county-tables/parcel.ndjson'))
pin_cids, full, loose, unit_idx, cid_info = C.defaultdict(set), C.defaultdict(list), C.defaultdict(list), C.defaultdict(set), {}
def nu(u): return re.sub(r'^(UNIT|APT|STE|SUITE|#)\s*', '', (u or '').upper().replace('#', ' ').strip()).strip().lstrip('0') or None
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    pin_cids[c['pin']].add(c['property_cid']); cid_info[c['property_cid']] = c
    if c['k_full']:
        e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
        if nu(c['unit']): unit_idx[(c['k_full'], nu(c['unit']))].add(c['property_cid'])
tpins = {r['pin'] for r in targets.values()}
def single_target(pin):
    cs = pin_cids.get(pin, set())
    return next(iter(cs)) if len(cs) == 1 and next(iter(cs)) in targets else None

def norm_key(street):
    kf, kl, u = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0].lstrip('0') == '': return None, None, None
    kf = ' '.join([kf.split()[0].lstrip('0')] + kf.split()[1:]); kl = ' '.join([kl.split()[0].lstrip('0')] + kl.split()[1:])
    return kf, kl, u
def addr_match(street, z):
    kf, kl, u = norm_key(street)
    if not kf: return None, 'no_usable_address', None, None
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match', kf, u
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property'), kf, u
    return None, 'ambiguous_multi_pin', kf, u

# retired PIN -> REID(s) -> current PIN
pin2reids = C.defaultdict(set)
for r in csv.DictReader(open(WK / 'roll-pins.csv')): pin2reids[r['pin']].add((r['yr'], r['reid']))
r2p = {r['reid']: r['pkey'] for r in csv.DictReader(open(WK / 'r2p.csv'))}
def trace(pin):
    rs = pin2reids.get(pin)
    if not rs: return None, 'pin_not_in_2019_2023_rolls', []
    cur = {r2p.get(reid) for _, reid in rs}
    if None in cur: return None, 'reid_not_in_current_extract', sorted(rs)
    if len(cur) > 1: return None, 'reids_map_to_several_current_pins', sorted(rs)
    p = next(iter(cur))
    if p not in parcels: return None, 'traced_pin_not_current_parcel', sorted(rs)
    return p, 'unique', sorted(rs)

v9 = C.defaultdict(set)
for r in csv.DictReader(open(WK / 'v9-pairs.csv')): v9[r['permit_number']].add((r['property_cid'], r['host']))

# group held rows by permit number (first-seen row is the cited one, as in energov-build.py)
rows = C.defaultdict(list)
for l in open(WK / 'held-county.ndjson'):
    x = json.loads(l)
    if x['number']: rows[x['number']].append(x)
layer_pt = {}
for n, xs in rows.items():
    for x in xs:
        if x['src'] == 'layer' and x.get('x') and x.get('y'): layer_pt.setdefault(n, (x['x'], x['y']))
# point-in-polygon for every held number with a point, smallest containing current polygon
with open(WK / 'pts.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['permit', 'x', 'y'])
    for n, (x, y) in layer_pt.items(): w.writerow([n, x, y])
if not (WK / 'pip.csv').exists():
    sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select permit, ST_Point(x::double, y::double) g from read_csv('{WK}/pts.csv', all_varchar=true);
copy (select permit, list(property_cid order by a)[1] property_cid from (select p.permit, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by permit) to '{WK}/pip.csv' (header);"""
    subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
pip = {r['permit']: r['property_cid'] for r in csv.DictReader(open(WK / 'pip.csv'))}

def ev_row(x):
    e = {k: x.get(k) for k in ('src', 'file', 'case_type', 'status', 'applied', 'issued', 'finaled', 'pin', 'addr', 'unit', 'zip', 'case_id')}
    if x['src'] == 'portal': e['source_http_request'] = {'method': 'POST', 'url': URL, 'headers': {'content-type': 'application/json'}, 'json': x['query']}
    else: e['source_http_request'] = {'method': 'GET', 'url': x.get('request_url')}; e['objectid'] = x.get('objectid'); e['x'] = x.get('x'); e['y'] = x.get('y')
    return e

out, st, conflicts = [], C.Counter(), C.Counter()
for n, xs in rows.items():
    x = xs[0]; ct = x['case_type']
    attached = v9.get(n, set())
    hit = None
    # rule a: any held row's PIN (current or traced)
    for y in xs:
        p = y['pin']
        if not re.fullmatch(r'\d{10}', p): continue
        if p in parcels:
            cid = single_target(p)
            if cid: hit = ('a_pin_current', cid, p, {'source_pin': p}, y); break
            if p in tpins and len(pin_cids[p]) > 1: st['a_skip: source PIN is a gap condo/multi-property PIN (condo rule on hold)'] += 1
        else:
            cp, why, rs = trace(p)
            if cp:
                cid = single_target(cp)
                if cid: hit = ('a_pin_retired_reid', cid, cp, {'retired_pin': p, 'roll_reids': [f'{a}:{b}' for a, b in rs], 'current_pin': cp}, y); break
                if cp in tpins: st['a_skip: traced PIN is a gap condo/multi-property PIN'] += 1
            elif any(single_target(r2p.get(reid, '')) for _, reid in rs): st[f'a_skip: retired PIN trace {why} (touches a gap PIN)'] += 1
    if not hit:
        # rule b and c on the cited row's address
        apin, acls, kf, u = addr_match(x['addr'], x['zip'] or None)
        ppcid = pip.get(n); ppin = cid_info.get(ppcid, {}).get('pin') if ppcid else None
        if apin and acls == 'unique' and ppin == apin:
            cid = single_target(apin)
            if cid: hit = ('b_strict_d9', cid, apin, {'address_class': acls, 'pip_property_cid': ppcid, 'point_from': 'layer X/Y of same permit number'}, x)
        if not hit and kf:
            uu = nu(x.get('unit')) or nu(u)
            if uu:
                cs = unit_idx.get((kf, uu), set())
                if len(cs) == 1 and next(iter(cs)) in targets:
                    cid = next(iter(cs)); hit = ('c_unit_exact', cid, targets[cid]['pin'], {'street_key': kf, 'unit': uu}, x)
    if not hit: continue
    rule, cid, pin, evd, y = hit
    if any(c == cid for c, _ in attached): continue
    if not_pi(y['case_type']): st[f'{rule}: not a property improvement type'] += 1; continue
    if attached:
        conflicts[(rule, 'number already attached in v9 to another property (' + ','.join(sorted({h for _, h in attached})) + ')')] += 1
        continue
    # address agreement evidence for rule a
    if rule.startswith('a_'):
        apin, acls, _, _ = addr_match(y['addr'], y['zip'] or None)
        evd['address_check'] = 'agrees' if apin == pin else (f'differs ({acls})' if apin else acls)
        ppcid = pip.get(n); evd['point_check'] = None if not ppcid else ('agrees' if cid_info.get(ppcid, {}).get('pin') == pin else 'differs')
    t = targets[cid]
    out.append({'permit_number': n, 'source': 'Wake County EnerGov portal' if y['src'] == 'portal' else 'Wake County BuildingPermits layer',
                'gap_property_cid': cid, 'gap_pin': t['pin'], 'town': t['town'], 'segment': t['segment'], 'rule': rule,
                'evidence': evd, 'permit': ev_row(y), 'held_rows_for_number': len(xs)})
    st[rule] += 1
with open(R / 'link-candidates.ndjson', 'w') as f:
    for o in out: f.write(json.dumps(o) + '\n')
props = C.defaultdict(set)
for o in out: props[(o['rule'], o['town'], o['segment'])].add(o['gap_property_cid'])
allp = C.defaultdict(set)
for o in out: allp[(o['town'], o['segment'])].add(o['gap_property_cid'])
rep = {'held_permit_numbers': len(rows), 'candidates': len(out), 'tally': dict(st.most_common()),
       'conflicts': {f'{a} | {b}': v for (a, b), v in conflicts.most_common()},
       'properties_by_rule_town_segment': {' | '.join(k): len(v) for k, v in sorted(props.items())},
       'properties_by_town_segment': {' | '.join(k): len(v) for k, v in sorted(allp.items())},
       'properties_total': len({o['gap_property_cid'] for o in out}),
       'address_check_rule_a': dict(C.Counter(o['evidence'].get('address_check') for o in out if o['rule'].startswith('a_'))),
       'point_check_rule_a': dict(C.Counter(o['evidence'].get('point_check') for o in out if o['rule'].startswith('a_')))}
json.dump(rep, open(R / 'link-candidates-stats.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
