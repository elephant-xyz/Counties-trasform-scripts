#!/usr/bin/env python3
"""D39 (user, 2026-11-29): Town of Cary monthly "Permits Issued" PDF reports, Apr 2011 – Jun 2013 (Internet Archive copies of
the old townofcary.org pages; D21 extended to them). Parsed by the v11 Cary gap agent (track-e/gap-v11/cary/scripts/parse-reports.py
-> work/report-permits.ndjson, each row with its Wayback URL and sha256). Link rule: address only, as for the Holly Springs
monthly reports — the report's street address names exactly one county property, and that property is in Cary.
Only permit numbers not already held (v11 tables, v12 approved Cary rows) are written; Cary uses one numbering series, so the
number dedupe is reliable. Type from the report kind/description (eSuite mapping); status Permitted (the reports list issued permits).
Output: v12/candidates-cary_reports.ndjson, v12/cary-reports-report.json
"""
import csv, json, re, subprocess, collections as C
from urllib.parse import quote as _q
def lexurl(u):  # lexicon URL pattern: Wayback "id_/" + original host/path without scheme or port; other characters percent-encoded
    m = re.match(r'^https?://web\.archive\.org/web/(\d+)id_/(?:https?://)?(.*)$', u)
    if not m: return u
    ts, rest = m.groups(); host, _, path = rest.partition('/')
    return f"https://web.archive.org/web/{ts}id_/{host.split(':')[0]}{_q('/' + path, safe='/#._%-')}"
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; TD = TB.parent / 'track-d'; CG = TB.parent / 'track-e/gap-v11/cary'; OUT = TB / 'v12'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
src = (TB / 'scripts/v10-candidates.py').read_text(); ns = {'re': re}; i = src.index('ESKIP = re.compile'); j = src.index('SITES = {', i); exec(src[i:j], ns); etype = ns['etype']
city = {}
with open(TB / 'src/hub-parcels/parcels.csv', newline='', encoding='utf-8-sig') as f:
    for r in csv.DictReader(f): city[r['PIN_NUM']] = r['CITY_DECODE'] or 'UNINCORPORATED'
full = C.defaultdict(list)
for c in csv.DictReader(open(TD / 'work/county_keys.csv', newline='')):
    if c['k_full']: full[c['k_full']].append(c)
parcels = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
held = set(subprocess.run(['duckdb', '-noheader', '-list', '-c', f"select distinct permit_number from read_parquet('{TB}/work/full-v11/tables/property_improvement/*.parquet')"], capture_output=True, text=True, check=True).stdout.split('\n'))
held |= {json.loads(l)['number'] for l in open(TB.parent / 'track-e/v12/candidates-approved-archive.ndjson')}
def iso(s):
    m = re.fullmatch(r'(\d{1,2})/(\d{1,2})/(\d{4})', (s or '').strip()); return f'{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}' if m else None
t = C.Counter(); out = []; seen = set(); props = set()
for l in open(CG / 'work/report-permits.ndjson'):
    r = json.loads(l); n = (r.get('permit') or '').strip()
    if not n or n in seen: t['duplicate_or_no_number'] += 1; continue
    seen.add(n)
    if n in held: t['already_held'] += 1; continue
    kind = r.get('kind')
    if kind == 'sf': typ, act = 'ResidentialConstruction', 'New'
    elif kind == 'mf': typ, act = 'ResidentialConstruction', 'New'
    else:
        typ, act = etype(r.get('desc'))
        if typ is None: t['not_an_improvement'] += 1; continue
        if (typ, act) == ('GeneralBuilding', None): act = 'Alteration'  # the report is "Additions/Alterations"
    kf = addr_key(' '.join((r.get('addr') or '').upper().split()))[0]
    cands = full.get(kf, []) if kf else []
    if len(cands) != 1: t['address_not_unique' if cands else 'address_no_match'] += 1; continue
    c = cands[0]
    if city.get(c['pin']) != 'CARY': t['property_not_in_cary'] += 1; continue
    if c['pin'] not in parcels: t['pin_not_a_parcel'] += 1; continue
    url = lexurl(r['source_url'])
    out.append({'number': n, 'pin': c['pin'], 'method': 'address only (unique) — Cary archived monthly "Permits Issued" report (D39)', 'type': typ, 'action': act,
                'status': 'Permitted', 'applied': iso(r.get('applied')), 'issued': iso(r.get('issued')), 'request': {'method': 'GET', 'url': url}})
    props.add(c['property_cid']); t['linked'] += 1
with open(OUT / 'candidates-cary_reports.ndjson', 'w') as f:
    for x in out: f.write(json.dumps(x) + '\n')
rep = {'counts': dict(t), 'properties': len(props)}
json.dump(rep, open(OUT / 'cary-reports-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
