#!/usr/bin/env python3
"""v12 inputs from the v11 per-town gap agents (track-e/gap-v11/<town>/candidates.ndjson) — APPROVED RULES ONLY:
  v12/unit-links.ndjson   D34 unit links = v11 unit links + new ones (all towns), merged per unit; each entry may carry
                          src_pins (PINs where the record is written) and ids (exact request identifiers)
  v12/unit-cache/         county-superset rows per unit (and per superset-added parcel), CID-checked by the transform
  v12/relink.json         parcel overrides for rows whose own PIN is retired/missing, linked by an approved rule
                          (Raleigh trade strict D9 "b" / D9-then-D34; county portal retired-PIN rows linked by PIN-in-source)
  v12/extra-parcels.ndjson  county-superset parcels missing from the published parcel table (county agent: 6 PINs)
  v12/inputs-report.json  counts, and every candidate left out with the reason
Left out (need a decision or a new reader): decision-only rows, flagged rows the agents did not propose, Cary Waterford Lake
(T2: permits attached nowhere in v11, no record to copy), well/septic layer rows (no reader in the transform yet), HS Tier B.
"""
import ast, csv, json, subprocess, collections as C
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; G = TB.parent / 'track-e/gap-v11'; OT = TB.parent / 'track-a/out3/wake-county-tables'
OUT = TB / 'v12'; (OUT / 'unit-cache').mkdir(parents=True, exist_ok=True)
keys = {}; cid_by_pin = C.defaultdict(list)
with open(TB.parent / 'track-d/work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f): keys[c['property_cid']] = c; cid_by_pin[c['pin']].append(c['property_cid'])
def L(v):  # list fields may be JSON lists or their str() form
    if v is None or v == '': return []
    if isinstance(v, list): return v
    try: return ast.literal_eval(v)
    except Exception: return [v]
def rows(town): return [json.loads(l) for l in open(G / town / 'candidates.ndjson')]
units = C.defaultdict(lambda: {'numbers': set(), 'ids': set(), 'src_pins': set(), 'rules': set(), 'towns': set()})
left = C.Counter(); took = C.Counter()
def unit(cid, number, rule, town, src_pins=(), rid=None):
    if cid not in keys: left[f'{town}: unit not in county keys'] += 1; return
    k = keys[cid]; u = units[cid]; u['numbers'].add(str(number).strip()); u['rules'].add(rule); u['towns'].add(town); u['pin'] = k['pin']; u['reid'] = k['reid']
    for p in src_pins:
        if p and p != k['pin']: u['src_pins'].add(p)
    if rid: u['ids'].add(rid)
    took[f'{town} unit links'] += 1
pins_of = lambda cids: [keys[c]['pin'] for c in L(cids) if c in keys]
relink = C.defaultdict(dict)
def rl(src, key, pin, method, town):
    if key in relink[src] and relink[src][key]['pin'] != pin: left[f'{town}: conflicting relink {src}'] += 1; return
    relink[src][key] = {'pin': pin, 'method': method}; took[f'{town} relinks ({src})'] += 1

# v11 unit links (kept as they were)
for l in open(TB / 'v11/unit-links.ndjson'):
    x = json.loads(l); u = units[x['unit_cid']]; u['numbers'].update(x['numbers']); u['rules'].update(x['rules']); u['towns'].update(x['towns']); u['pin'] = x['pin']; u['reid'] = x['reid']
# Raleigh (full-portal D34 c1/c2; D9-then-D34 for trade rows with a retired PIN; strict D9 'b')
for r in rows('raleigh'):
    ev = r.get('evidence') or {}; rule = r['rule']
    if rule in ('c1', 'c2'):
        if not r['in_v11']:
            if r['source'] != 'raleigh_trade': left[f"Raleigh: {r['source']} row not in v11 (no reader path)"] += 1; continue
            if not (ev.get('address_pin') and ev.get('address_pin') == ev.get('polygon_pin')): left['Raleigh: trade row, address/polygon PIN disagree'] += 1; continue
            rl('raleigh_trade', r['request_identifier'], ev['address_pin'], 'retired PIN; address+point agree (strict D9, round 2)', 'Raleigh')
        unit(r['gap_property_cid'], r['permit_number'], f'raleigh_{rule}_full_portal', 'Raleigh', [r['gap_pin'], ev.get('source_pin'), ev.get('address_pin'), ev.get('polygon_pin')], r['request_identifier'])
    elif rule == 'b':
        rl('raleigh_trade', r['request_identifier'], r['gap_pin'], 'retired PIN; address+point agree (strict D9, round 2)', 'Raleigh')
    else: left[f"Raleigh: rule {rule} ({r['source']}) needs a well reader"] += 1
# Apex (D34 c/d/a+c; new rows not in v11 have no record to copy yet)
for r in rows('apex'):
    if r.get('v11_state') == 'not_in_v11': took['Apex new rows (v12/candidates-esuite_apex-d34.ndjson)'] += 1
    unit(r['property_cid'], r['permit_number'], f"apex_{r['rule']}", 'Apex', [r['pin']] + pins_of(r.get('v11_property_cids_same_pin')), r.get('request_identifier'))
# Garner (D34a/b; flags and the well row excluded)
for r in rows('garner'):
    if not str(r.get('rule', '')).startswith('D34'): left[f"Garner: {r.get('rule') or r.get('candidate_type')}"] += 1; continue
    if r.get('cancelled_or_withdrawn') is True: pass  # still the unit's own permit record (published as on the complex)
    unit(r['property_cid'], r['permit_number'], f"garner_{r['rule']}", 'Garner', [r['pin']])
# Fuquay-Varina (D34; 8 harvested after v11 arrive with the harvest rows)
for r in rows('fuquay-varina'):
    unit(r['property_cid'], r['permit_number'], f"fv_{r['rule']}", 'Fuquay-Varina', [r['pin']] + pins_of(r.get('already_in_v11_on')), r.get('request_identifier'))
# Holly Springs (Tier A D34 only; Tier B = P35 decision)
for r in rows('holly-springs'):
    if r.get('tier') != 'A': left['Holly Springs: Tier B (P35 decision)'] += 1; continue
    unit(r['property_cid'], r['permit_number'], 'hs_d34', 'Holly Springs', [r['pin']] + pins_of([r.get('complex_property_cid_in_v11')]), r.get('request_identifier'))
# Cary (T1: D32 other-PIN units + D31 c_unit; D31 strict rows come in via track-e/v12/candidates-approved-archive.ndjson; T2 Waterford left out)
for r in rows('cary'):
    d = str(r.get('decision')); rule = str(r.get('rule'))
    if d == 'D32a_unit_number': unit(r['property_cid'], r['permit_number'], 'cary_d32a', 'Cary', [r['pin']] + [p for p in L(r.get('v11_permit_on_pins'))])
    elif d == 'D31_normal_rules' and rule == 'c_unit': unit(r['property_cid'], r['permit_number'], 'cary_d31_unit', 'Cary', [r['pin']])
    elif d == 'D31_normal_rules': took['Cary D31 strict (archive rows)'] += 1
    elif rule.startswith('D34'): left['Cary: Waterford Lake (T2, permit attached nowhere in v11)'] += 1
    else: left[f'Cary: {d} {rule}'] += 1
# County-inspected towns (D34 own address; rule a: superset parcels + wells)
extra = {}
for r in rows('county-inspected'):
    if r['rule'] == 'd34_own_address':
        unit(r['gap_property_cid'], r['permit_number'], 'county_d34_own_address', r.get('town', '').title(), [r['gap_pin'], r.get('source_pin')] + pins_of(r.get('also_on_property')))
    elif r['rule'] == 'a_pin_in_source' and r['source'] in ('county_portal', 'county_layer', 'raleigh_portal', 'raleigh_trade', 'wake_county'):
        if r['gap_pin'] not in extra: extra[r['gap_pin']] = r['gap_property_cid']
        took['county superset-parcel permits'] += 1
    else: left[f"county: {r['rule']} {r['source']} (needs a well/septic reader)"] += 1
# Wake Forest (normal rule c only)
for r in rows('wake-forest'):
    if r['rule'] == 'c': unit(r['property_cid'], r['permit_number'], 'wf_c', 'Wake Forest', [r['pin']] + pins_of(r.get('v11_property_cids_same_pin')))
    else: left[f"Wake Forest: {r['rule']} (decision)"] += 1
# Durham Brellon (D30): premapped row for the next build
dur = [r for r in rows('angier-durham') if r.get('town') == 'DURHAM' and str(r.get('rule', '')).startswith('D30') and r.get('v11_class') == 'existing_rule_D30_not_in_v11']
left['Angier: Wake Tax workbook rows (P26 decision)'] += sum(1 for r in rows('angier-durham') if r.get('town') == 'ANGIER')

# D37 archived Wake Tax workbooks: unit accounts (records on the PIN, copied to the unit) — scripts/v12-tax-workbook.py
for l in open(OUT / 'tax-units.ndjson'):
    x = json.loads(l)
    for n, rid in zip(x['numbers'], x['ids']) if len(x['numbers']) == len(x['ids']) else [(n, None) for n in x['numbers']]:
        unit(x['unit_cid'], n, 'wake_tax_report_D37', x['town'], [x['pin']], rid)
    for rid in x['ids']: units[x['unit_cid']]['ids'].add(rid)
# unit + extra-parcel caches from the county superset tables
need = list(units) + list(extra.values())
(OUT / 'cids.csv').write_text('property_cid\n' + '\n'.join(need) + '\n')
sql = f"""create temp table u as select * from read_csv('{OUT}/cids.csv', all_varchar=true);
copy (select p.* from read_parquet('{OT}/parcel/*.parquet') p join u using(property_cid)) to '{OUT}/c-parcel.ndjson' (format json);
copy (select a.*, x.property_cid as unit_cid from read_parquet('{OT}/address/*.parquet') a join read_parquet('{OT}/address_has_parcel/*.parquet') x on a.cid = x.from_cid join u on u.property_cid = x.property_cid) to '{OUT}/c-address.ndjson' (format json);
copy (select pr.*, x.property_cid as unit_cid from read_parquet('{OT}/property/*.parquet') pr join read_parquet('{OT}/property_has_parcel/*.parquet') x on pr.cid = x.from_cid join u on u.property_cid = x.property_cid) to '{OUT}/c-property.ndjson' (format json);"""
subprocess.run(['duckdb', '-c', sql], check=True)
def load(n, key): return {json.loads(l)[key]: json.loads(l) for l in open(OUT / n)}
par, adr, prp = load('c-parcel.ndjson', 'property_cid'), load('c-address.ndjson', 'unit_cid'), load('c-property.ndjson', 'unit_cid')
miss = C.Counter(); n = 0
with open(OUT / 'unit-links.ndjson', 'w') as f:
    for cid, u in sorted(units.items()):
        if cid not in par or cid not in adr: miss['unit: no superset parcel/address row'] += 1; continue
        (OUT / 'unit-cache' / f'{cid}.json').write_text(json.dumps({'parcel': par[cid], 'address': adr[cid], 'property': prp.get(cid)}))
        e = {'unit_cid': cid, 'reid': u['reid'], 'pin': u['pin'], 'numbers': sorted(u['numbers']), 'rules': sorted(u['rules']), 'towns': sorted(u['towns'])}
        if u['src_pins']: e['src_pins'] = sorted(u['src_pins'])
        if u['ids']: e['ids'] = sorted(u['ids'])
        f.write(json.dumps(e) + '\n'); n += 1
with open(OUT / 'extra-parcels.ndjson', 'w') as f:
    for pin, cid in sorted(extra.items()):
        if cid not in par or cid not in adr: miss['extra parcel: no superset row'] += 1; continue
        p = OUT / 'unit-cache' / f'{cid}.json'; p.write_text(json.dumps({'parcel': par[cid], 'address': adr[cid], 'property': prp.get(cid)}))
        f.write(json.dumps({'pin': pin, 'property_cid': cid, 'cache': str(p)}) + '\n')
if (OUT / 'suffix-relink.json').exists():  # D38 street-suffix spellings (scripts/v12-suffix.py)
    for src, m in json.load(open(OUT / 'suffix-relink.json')).items():
        for k, v in m.items():
            if k in relink[src] and relink[src][k]['pin'] != v['pin']: left[f'suffix relink conflict {src}'] += 1; continue
            relink[src][k] = v; took[f'D38 relinks ({src})'] += 1
json.dump(relink, open(OUT / 'relink.json', 'w'))
with open(OUT / 'durham-d30.ndjson', 'w') as f:
    for r in dur: f.write(json.dumps(r) + '\n')
v11u = sum(1 for _ in open(TB / 'v11/unit-links.ndjson'))
rep = {'units_total': n, 'units_v11': v11u, 'units_new': n - v11u, 'extra_parcels': len(extra), 'relinks': {k: len(v) for k, v in relink.items()},
       'durham_d30_rows': len(dur), 'taken': dict(took), 'left_out': dict(left), 'missing': dict(miss)}
json.dump(rep, open(OUT / 'inputs-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
