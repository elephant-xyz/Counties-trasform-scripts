#!/usr/bin/env python3
import os
"""gap-v11 Apex: candidates for the 1,126 Apex buildings still without a permit after v11, from permits ALREADY HELD, under the
existing rules only. Read-only on every input; no request is made; nothing is built.
Adapted from track-e/gap-v9/round2/wake-forest/scripts/link-candidates.py (same rules, same normaliser with Apex town names).

Held permit sources (Apex + county):
  esuite_slice    Apex eSuite number-slice harvest 2008-2026: track-b/apex/harvest/rows.ndjson
  esuite_reparse  rows recovered from the SAME saved slice pages (D29; work/permits-esuite-reparse.ndjson, scripts/reparse-apex.py)
  esuite_addr     Apex eSuite search by each gap property's own address (gap-v9/apex/harvest-esuite-address/results.ndjson, exact rows)
  apex_co         Apex CO_Layer_FY2122 (track-b/src/apex-co): address + point
  wake_layer      Wake County permit layer (track-b/src/wake-county/rows.ndjson.gz): PIN, address, point
  portal          Wake County EnerGov portal rows held on disk (street runs, EC2 runs, full-search saved pages)
Rules (existing, approved):
  a  PIN in the source = the gap property's current PIN, and the PIN carries one property            [layer, portal]
  b  D9 strict: address match and the smallest containing parcel polygon give the same PIN            [layer, CO, portal w/o PIN]
  c  eSuite address rule: the address names exactly one property (for a condo unit: the unit's own     [eSuite]
     unique street address = D34 (b))
  d  D34 (a): the address names the unit (unit number) of exactly one property among several          [all]
A permit already in v11 on ANOTHER property of the same PIN (the complex) + rule c/d on the unit = a D34 unit link (add, don't move).
Output: candidates.ndjson (one line per permit x gap property), work/link-summary.json, work/evidence-by-property.ndjson
"""
import csv, gzip, json, re, subprocess, sys, collections as C
from pathlib import Path
HERE = Path(__file__).resolve().parent; sys.path.insert(0, str(HERE))
from norm import norm, kfull, kloose
ROOT = Path(os.environ['WAKE_WORK_DIR']) / '.'; TB = ROOT / 'track-b'; TD = ROOT / 'track-d'; G9 = ROOT / 'track-e/gap-v9'
OUTD = HERE.parent; W = OUTD / 'work'

_es = (TB / 'scripts/esuite-build.py').read_text(); _ns = {'re': re}
exec(_es[_es.index('SKIP = re.compile'):_es.index('STATUS = {')], _ns); esuite_type = _ns['type_of']
_eg = (TB / 'scripts/energov-build.py').read_text(); _ng = {'re': re}
exec(_eg[_eg.index('SKIP = re.compile'):_eg.index('STATUS = {')], _ng); EG_SKIP = _ng['SKIP']
def portal_skip(ct): return bool(EG_SKIP.search(ct) or ('Wastewater' in ct and 'Repair' not in ct and 'Septic' not in ct and 'Abandon' not in ct and 'Accessory' not in ct and 'Residential' not in ct))

published = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
props = {}; by_pin = C.defaultdict(list)
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        c['n'] = norm(c['ua']); c['unit'] = c['n']['unit'] if c['n'] else None; props[c['property_cid']] = c; by_pin[c['pin']].append(c['property_cid'])
IF, IL = C.defaultdict(list), C.defaultdict(list)
for cid, c in props.items():
    if c['n'] and c['n']['num'] != '0': IF[kfull(c['n'])].append(cid); IL[kloose(c['n'])].append(cid)
targets = {t['property_cid']: t for t in csv.DictReader(open(ROOT / 'track-e/gap-v11/apex-no-permit.csv', newline=''))}
tpins = C.defaultdict(list)
for t in targets.values(): tpins[t['pin']].append(t['property_cid'])

def compat(a, b): return all(not (a[k] and b[k] and a[k] != b[k]) for k in ('pre', 'stype', 'post'))
def addr_link(text, zip_=None):
    n = norm(text)
    if not n or n['num'] == '0' or not n['name']: return None, None, None, 'no_usable_address'
    def cands(n):
        cf = IF.get(kfull(n))
        if cf: return cf, 'full'
        return [x for x in IL.get(kloose(n), []) if compat(n, props[x]['n'])], 'loose_compatible'
    cand, how = cands(n)
    if not cand and not n['stype'] and len(n['words']) > 1 and len(n['words'][-1]) <= 4:
        n2 = dict(n, name=''.join(n['words'][:-1]), words=n['words'][:-1], unit=n['unit'] or n['words'][-1].lstrip('0') or '0'); c2, h2 = cands(n2)
        if c2: n, cand, how = n2, c2, h2 + '+trailing_unit'
    if not cand: return None, None, None, 'no_match'
    if zip_ and any(props[x]['zip'] == zip_ for x in cand): cand = [x for x in cand if props[x]['zip'] == zip_]
    pins = {props[x]['pin'] for x in cand}
    unit = n['unit'] if n['unit'] and not n['multi'] else None
    if unit:
        um = [x for x in cand if props[x]['unit'] == unit]
        if len(um) == 1 and len(cand) > 1: x = um[0]; return 'd', x, props[x]['pin'], f'{how}; unit {unit} = own address unit of 1 of {len(cand)} properties on {len(pins)} PIN(s)'
    if len(pins) == 1:
        pin = next(iter(pins))
        if len(cand) == 1: return 'c', cand[0], pin, f'{how}; unique property'
        return 'c', None, pin, f'{how}; one PIN, {len(cand)} properties' + ('; unit not matched' if unit else '; no unit' if not n['multi'] else '; multi-unit range')
    return None, None, None, f'ambiguous_multi_pin ({len(pins)} PINs)' + (f'; unit {unit} not unique' if unit else '')

# ---- v11 state ----
v11_num = C.defaultdict(set); v11_rid = C.defaultdict(set)
with open(W / 'v11-all-ids.csv', newline='') as f:
    for r in csv.DictReader(f): v11_num[r['permit_number']].add(r['property_cid']); v11_rid[r['request_identifier']].add(r['property_cid'])
def v11_state(num, rid, pin, src=None):
    # D29 rows recovered from saved pages are, by construction, a DIFFERENT permit (other detail_id) from the v11 record with that number
    if src == 'esuite_reparse' and rid not in v11_rid: return 'not_in_v11', []
    on = v11_rid.get(rid) if rid and rid in v11_rid else v11_num.get(num, set())
    same = sorted(x for x in on if props.get(x, {}).get('pin') == pin)
    return ('on_same_pin_other_property' if same else 'number_in_v11_elsewhere' if on else 'not_in_v11'), same

def raw_unit(line):  # unit text as printed (designator words dropped, leading zeros KEPT)
    n = norm(line)
    if not n or not n['unit']: return None
    s_ = ' '.join(line.upper().split()); s_ = re.sub(r',?\s*NC\s+\d{5}(-?\d{4})?\s*$', '', s_).split(',')[0]
    s_ = re.sub(r'\s+(APEX|NEW HILL|CARY|HOLLY SPRINGS|RALEIGH)$', '', s_)
    return re.sub(r'^(UNIT|APT|STE|SUITE|BLDG|#|SP|SPACE|RM|FL)\s*', '', s_.split()[-1] if len(s_.split()) else '')
def flags(raw_addr, cid):
    a, b = norm(raw_addr), props[cid]['n']; ks = ('num', 'pre', 'name', 'stype', 'post', 'unit')
    ex = bool(a and b and all((a[k] or None) == (b[k] or None) for k in ks))
    f = {'address_exact': ex}
    if ex and a['unit']:
        ru, pu = raw_unit(raw_addr), raw_unit(props[cid]['ua'])
        f['unit_as_printed_equal'] = (ru == pu); 
        if ru != pu: f['unit_note'] = f'source unit {ru!r} vs property unit {pu!r} (designator word / leading zeros only)'
    if not ex and a and b: f['address_diff'] = {k: [a[k], b[k]] for k in ks if (a[k] or None) != (b[k] or None)}
    return f

out, tally, ev = [], C.Counter(), C.defaultdict(lambda: C.defaultdict(list))
def note(cid, src, what): ev[cid][src].append(what)
def emit(rule, cid, src, num, rid, ptype, status, raw_addr, detail, request, receipt, extra=None):
    t = targets[cid]; st, same = v11_state(num, rid, t['pin'], src)
    if cid in same: tally[(src, 'already_on_this_property')] += 1; return
    kind = ('D34_unit_link' if t['segment'] == 'condo_unit_on_covered_pin' or len(by_pin[t['pin']]) > 1 else 'same_pin_copy') if st == 'on_same_pin_other_property' else 'new_link'
    rec = {'rule': rule, 'kind': kind, 'segment': t['segment'], 'property_cid': cid, 'pin': t['pin'], 'reid': t['reid'], 'property_type': t['property_type'],
           'target_year_built': t['year_built'] or None, 'target_address': t['address'], 'source': src, 'permit_number': num, 'request_identifier': rid,
           'source_type': ptype, 'source_status': status, 'source_address': raw_addr, 'match': detail, 'v11_state': st, 'v11_property_cids_same_pin': same,
           'request': request, 'receipt': receipt}
    if extra: rec.update(extra)
    rec.update(flags(raw_addr, cid))
    out.append(rec); tally[(src, rule, kind, t['segment'])] += 1

def esuite_row(src, num, did, typ, status, addr, request, receipt):
    z = (re.search(r'(\d{5})(?:-\d{4})?\s*$', addr or '') or [None, None])[1]
    rule, cid, pin, det = addr_link(addr, z)
    if pin in tpins:
        for c in tpins[pin]:
            if c != cid: note(c, src, f'{num} on same PIN ({det})')
    if not cid or cid not in targets: tally[(src, 'no_target', rule or det.split(' (')[0])] += 1; return
    note(cid, src, f'{num} {typ} -> rule {rule}')
    if not num: tally[(src, 'no_permit_number')] += 1; return
    tm = esuite_type(typ or '')
    if tm is None: tally[(src, 'type_excluded')] += 1; note(cid, src, f'{num} type excluded'); return
    emit(rule, cid, src, num, f'{num}|{did}' if did else num, typ, status, addr, det, request, receipt, {'detail_id': did, 'mapped_type': tm[0]})

URL = 'https://secure.apexnc.org/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx'
seen = set()
for l in open(TB / 'apex/harvest/rows.ndjson'):
    r = json.loads(l); seen.add(r['detail_id'])
    esuite_row('esuite_slice', r['number'], r['detail_id'], r['type'], r['status'], r['address'],
               {'method': 'GET', 'url': URL, 'multiValueQueryString': {'permitNumber': [r['leaf']], 'permitType': ['-1'], 'serviceAddress': ['']}},
               {'harvest_rows': 'track-b/apex/harvest/rows.ndjson', 'receipts': 'track-b/apex/harvest/receipts.ndjson'})
for l in open(W / 'permits-esuite-reparse.ndjson'):
    r = json.loads(l)
    if r['detail_id'] in seen: continue
    seen.add(r['detail_id']); esuite_row('esuite_reparse', r['number'], r['detail_id'], r['type'], r['status'], r['address'], r['request'], dict(r['receipt'], raw_file=r['raw_file']))
for l in open(G9 / 'apex/harvest-esuite-address/results.ndjson'):
    d = json.loads(l)
    for x in d.get('exact_rows') or []:
        if x.get('detail_id') in seen: continue
        seen.add(x.get('detail_id'))
        esuite_row('esuite_addr', x['number'], x.get('detail_id'), x['type'], x['status'], x['address'], {'method': 'GET', 'url': d['url']},
                   {'results': 'track-e/gap-v9/apex/harvest-esuite-address/results.ndjson', 'receipt_n': d.get('receipt_n'), 'receipts': 'track-e/gap-v9/apex/harvest-esuite-address/receipts.ndjson'})

# ---- point sources: CO layer, county layer, portal rows without a current PIN ----
need_pip, hold = [], []
co_rows = []
for r in (json.loads(l) for l in open(TB / 'src/apex-co/receipts.ndjson')):
    body = json.loads(gzip.open(TB / f"src/apex-co/{str(r['page']).zfill(5)}.json.gz").read())
    for f_ in body['features']: co_rows.append((f_, r['url']))
cocnt = C.Counter(str(f_['attributes'].get('PermitNumb')) for f_, _ in co_rows)
for f_, url in co_rows:
    a = f_['attributes']; num = str(a.get('PermitNumb') or '').strip(); g = f_.get('geometry') or {}
    rule, cid, p2, det = addr_link(a.get('Service_Ad'))
    if p2 in tpins:
        for c in tpins[p2]: note(c, 'apex_co', f'{num} address -> PIN ({det})')
        if cocnt[num] > 1: tally[('apex_co', 'number_on_several_rows')] += 1; continue
        if g.get('x') is not None: k = f"co{a['FID']}"; need_pip.append((k, g['x'], g['y'])); hold.append((k, 'apex_co', num, num, a.get('Type'), 'Completed', a.get('Service_Ad'), rule, cid, p2, det, {'method': 'GET', 'url': url}, {'fid': a['FID']}, None))
for l in gzip.open(TB / 'src/wake-county/rows.ndjson.gz', 'rt'):
    x = json.loads(l); a = x['attributes']; num = (a.get('PERMIT_NUMBER') or '').strip(); pin = (a.get('PIN') or '').strip()
    if not num: continue
    req = {'method': 'GET', 'url': x['request_url']}; rc = {'layer_rows': 'track-b/src/wake-county/rows.ndjson.gz', 'OBJECTID': a['OBJECTID']}
    rule, cid, p2, det = addr_link(a.get('MAILING_ADDRESS'), (a.get('MAILING_POSTAL_CODE') or '')[:5] or None)
    if pin in tpins and pin in published:
        for c in tpins[pin]: note(c, 'wake_layer', f'{num} PIN in source ({a.get("PERMIT_TYPE")})')
        if rule == 'd' and p2 == pin and cid in targets: emit('a+d', cid, 'wake_layer', num, num, a.get('PERMIT_TYPE'), a.get('PERMIT_STATUS'), a.get('MAILING_ADDRESS'), 'PIN in source; ' + det, req, rc); continue
        if rule == 'c' and cid in targets and p2 == pin: emit('a+c', cid, 'wake_layer', num, num, a.get('PERMIT_TYPE'), a.get('PERMIT_STATUS'), a.get('MAILING_ADDRESS'), 'PIN in source; ' + det, req, rc); continue
        for c in tpins[pin]:
            if len(by_pin[pin]) == 1: emit('a', c, 'wake_layer', num, num, a.get('PERMIT_TYPE'), a.get('PERMIT_STATUS'), a.get('MAILING_ADDRESS'), 'PIN in source = current parcel', req, rc)
        continue
    if p2 in tpins:
        for c in tpins[p2]: note(c, 'wake_layer', f'{num} address -> PIN, source PIN {pin or "none"} ({det})')
        if not (pin in published) and a.get('X') is not None:
            k = f"wl{a['OBJECTID']}"; need_pip.append((k, a['X'], a['Y'])); hold.append((k, 'wake_layer', num, num, a.get('PERMIT_TYPE'), a.get('PERMIT_STATUS'), a.get('MAILING_ADDRESS'), rule, cid, p2, det, req, rc, a.get('PIN')))

def portal_rows():
    E = TB / 'energov'
    for fp in [E / 'streets-run/permits.ndjson'] + sorted(E.glob('browser-run/*.ndjson')) + [E / 'ec2-run/permits.ndjson', E / 'ec2-run2/streets-run/permits.ndjson']:
        if fp.exists():
            for l in open(fp): yield json.loads(l), str(fp.relative_to(ROOT))
    F = E / 'full-run'
    for l in open(F / 'client/receipts.ndjson'):
        r = json.loads(l)
        if r['status'] != 200 or r['path'] != '/api/energov/search/search': continue
        b = r['body'] or {}; q = {'Keyword': b.get('Keyword'), 'ExactMatch': False, 'SearchModule': 1, 'FilterModule': 2, 'PageNumber': b.get('PageNumber'), 'PageSize': 1000}
        d = json.loads(gzip.decompress((F / 'client/pages' / f"{r['n']:06d}.json.gz").read_bytes()))
        for x in (d.get('Result') or {}).get('EntityResults') or []: yield dict(x, _query=q), f"track-b/energov/full-run/client/pages/{r['n']:06d}.json.gz"
PURL = 'https://wakecountync-energovpub.tylerhost.net/apps/selfservice/api/energov/search/search'
seenp = set()
for r, fp in portal_rows():
    n = (r.get('CaseNumber') or '').strip()
    if not n or n in seenp: continue
    seenp.add(n); ct = (r.get('CaseType') or '').strip(); pin = (r.get('MainParcel') or '').strip()
    ad = r.get('Address') or {}; text = ' '.join((r.get('AddressDisplay') or ad.get('FullAddress') or '').split())
    q = r.get('_query') or {'Keyword': r.get('street'), 'ExactMatch': True, 'SearchModule': 1, 'FilterModule': 2, 'PageSize': 1000}
    req = {'method': 'POST', 'url': PURL, 'headers': {'content-type': 'application/json'}, 'json': q}; rc = {'portal_rows': fp, 'CaseId': r.get('CaseId')}
    z = (ad.get('PostalCode') or '')[:5] or None
    if pin in tpins and pin in published:
        rule, cid, p2, det = addr_link(text, z)
        for c in tpins[pin]: note(c, 'portal', f'{n} {ct} PIN in source')
        if portal_skip(ct): tally[('portal', 'type_excluded')] += 1; continue
        if rule in ('c', 'd') and p2 == pin and cid in targets: emit('a+' + rule, cid, 'portal', n, n, ct, r.get('CaseStatus'), text, 'PIN in source; ' + det, req, rc); continue
        for c in tpins[pin]:
            if len(by_pin[pin]) == 1: emit('a', c, 'portal', n, n, ct, r.get('CaseStatus'), text, 'PIN in source = current parcel', req, rc)
        continue
    if not text or not any(t_ in text.upper() for t_ in ('APEX', 'NEW HILL', '2750', '2752', '2753')): continue
    rule, cid, p2, det = addr_link(text, z)
    if p2 in tpins:
        for c in tpins[p2]: note(c, 'portal', f'{n} {ct} address -> PIN, source PIN {pin or "none"} ({det})')
        if portal_skip(ct): tally[('portal', 'type_excluded')] += 1; continue
        # county portal rows carry no point: the energov-build rule is address-only on a unique property (retired / no PIN)
        if rule and cid in targets: emit(rule, cid, 'portal', n, n, ct, r.get('CaseStatus'), text, ('retired PIN; ' if pin else 'no PIN; ') + det, req, rc, {'source_pin': pin or None})

if need_pip:
    with open(W / 'points.csv', 'w', newline='') as f: w = csv.writer(f); w.writerow(['k', 'x', 'y']); w.writerows(need_pip)
    sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select k, ST_Point(x::double, y::double) g from read_csv('{W}/points.csv', all_varchar=true);
copy (select k, list(property_cid order by a)[1] property_cid from (select p.k, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by k) to '{W}/pip.csv' (header);"""
    subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
    pip = {r['k']: props.get(r['property_cid'], {}).get('pin') for r in csv.DictReader(open(W / 'pip.csv'))}
    for k, src, num, rid, typ, st, addr, rule, cid, p2, det, req, rc, spin in hold:
        ppin = pip.get(k)
        if ppin != p2:
            tally[(src, 'strict_rejected', 'point_pin_differs' if ppin else 'point_outside_parcels')] += 1
            for c in tpins[p2]: note(c, src, f'{num} strict rejected: point in {ppin}')
            continue
        tcids = [cid] if cid else [c for c in tpins[p2] if len(by_pin[p2]) == 1]
        for c in tcids:
            if c in targets: emit('b' if rule == 'c' else 'b+d', c, src, num, rid, typ, st, addr, f'address+point agree ({det}; polygon smallest)', req, rc, {'source_pin': spin})

with open(OUTD / 'candidates.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
with open(W / 'evidence-by-property.ndjson', 'w') as f:
    for cid in targets: f.write(json.dumps({'property_cid': cid, 'evidence': {k: v[:20] for k, v in ev.get(cid, {}).items()}}) + '\n')
cov = C.defaultdict(set)
for x in out: cov[(x['kind'], x['segment'])].add(x['property_cid'])
summ = {'candidate_links': len(out), 'properties_by_kind_segment': {'|'.join(k): len(v) for k, v in sorted(cov.items())},
        'properties_total': len({x['property_cid'] for x in out}), 'tally': {'|'.join(map(str, k)): v for k, v in sorted(tally.items())}}
json.dump(summ, open(W / 'link-summary.json', 'w'), indent=1); print(json.dumps(summ, indent=1))
