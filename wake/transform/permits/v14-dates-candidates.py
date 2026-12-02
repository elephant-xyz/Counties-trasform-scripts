#!/usr/bin/env python3
"""v14: map a wake-dates-fill snapshot (dates.csv) to premapped candidate files for transform.mjs.

Usage: python3 -I v14-dates-candidates.py <snapshot-dir> <local-csv-dir> <recheck-kept-csv> <out-dir>
  <local-csv-dir>: county-parcels.csv, v12-parcels.csv (= published v13 parcels), v12-links.csv (= published v13 links)
  <recheck-kept-csv>: kept.csv of the 0315 recheck (v14 validator), so a permit already added from 0315 is not added twice
Rules (owner 2026-12-02): dated permits only; a row must keep at least one date on or before the build fetch day (2026-11-26).
A permit already DATED on the same property in v13 is dropped; a permit v13 holds only UNDATED gets its dated record added
(same rule as the v13 recheck). Cross-source duplicates inside the snapshot (property + normalized number + first date) are kept once.
POST pin-batch ArcGIS queries are recorded as the same query narrowed to this row's PIN (the snapshot's bodies are cut at 2,000 characters).
"""
import csv, json, re, sys, collections as C
from pathlib import Path
from urllib.parse import parse_qs, urlencode

SNAP, LOC, KEPT, OUT = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4])
OUT.mkdir(parents=True, exist_ok=True)
TB = Path(__file__).resolve().parent.parent
src = (TB / 'scripts/v10-candidates.py').read_text(); ns = {'re': re}; i = src.index('ESKIP = re.compile'); j = src.index('SITES = {', i); exec(src[i:j], ns)
etype = ns['etype']
vsrc = (TB / 'scripts/v14-recheck-validate.py').read_text()
ns2 = {'re': re, 'urlsplit': None}
exec('from urllib.parse import urlsplit, parse_qs, quote as _uq\n' + vsrc[vsrc.index('LEXURL = re.compile'):vsrc.index('def url(u):')], ns2)
exec(vsrc[vsrc.index('STAT = {'):vsrc.index('def iso(d)')], ns2)
req, LEXURL, status = ns2['req'], ns2['LEXURL'], ns2['status']
FETCH_DAY = '2026-11-26'

def rd(p): return csv.DictReader(open(p, newline='', encoding='utf-8'))
def norm(n):
    s = re.sub(r'[^0-9A-Z]', '', (n or '').upper())
    return re.sub(r'\d+', lambda m: str(int(m.group())), s)
def ok(d): return bool(re.fullmatch(r'\d{4}-\d{2}-\d{2}', d or '')) and '1900' <= d[:4] and d <= FETCH_DAY

# the county parcel's own property wins: in v13 a complex PIN also carries its unit properties (D34), and a row on a unit
# property would be placed on the complex by transform.mjs, so such rows are held out
parcel = {r['pin']: r['property_cid'] for r in rd(LOC / 'v12-parcels.csv')}
parcel.update({r['pin']: r['property_cid'] for r in rd(LOC / 'county-parcels.csv')})
DF = ('permit_issue_date', 'application_received_date', 'completion_date', 'final_inspection_date', 'permit_close_date')
dated_v13, held_any = C.defaultdict(set), C.defaultdict(set)
for r in rd(LOC / 'v12-links.csv'):
    k = norm(r['permit_number']); held_any[r['property_cid']].add(k)
    if any(r.get(c) for c in DF): dated_v13[r['property_cid']].add(k)
kept0315 = {(r['property_cid'], norm(r['permit_number'])) for r in rd(KEPT)}

FAM = {'wake-raleigh-open-data': ('Raleigh', 'dfill_raleigh_open_data'), 'wake-tax-permit-reports': ('Wake County', 'dfill_wake_tax_report'),
       'wake-county-permits-layer': ('Wake County', 'dfill_wake_county_layer'), 'wake-county-septic-agol': ('Wake County', 'dfill_wake_septic'),
       'wake-assessor-permit-dates': ('Wake County', 'dfill_wake_assessor'), 'wake-apex-co-layer': ('Apex', 'dfill_apex_co'),
       'wake-cary-arcgis-permits': ('Cary', 'dfill_cary_arcgis'), 'wake-holly-springs-portal': ('Holly Springs', 'dfill_hs_portal'),
       'wake-cary-open-data': ('Cary', 'dfill_cary_open_data'), 'wake-cary-click2gov': ('Cary', 'dfill_cary_click2gov'),
       'wake-cary-archived-reports': ('Cary', 'dfill_cary_archived')}

def request(r):
    url, q, body, meth = r['request_url'].strip(), r['request_query'].strip(), r['request_body'].strip(), (r['request_method'] or 'GET').upper()
    if meth == 'POST' and body:
        b = parse_qs(body, keep_blank_values=True)
        w = (b.get('where') or [''])[0]
        m = re.match(r'^\s*(\w+)\s+in\s*\(', w, re.I)
        if m:  # pin-batch query, narrowed to this row's PIN (snapshot bodies are truncated)
            body = urlencode({'where': f"{m.group(1)} in ('{r['pin']}')", 'outFields': '*', 'returnGeometry': 'false', 'f': 'json'})
        out = req(url); out['method'] = 'POST'; out['headers'] = {'content-type': 'application/x-www-form-urlencoded'}; out['body'] = body
        return out
    return req(url + ('?' + q if q else ''))

# D34 unit links match a unit to its complex's record by permit number; a second record with the same number on the complex
# (or a src_pin) makes the number ambiguous and the v13 unit link is dropped, so such rows are held out (keeps v14 a superset of v13)
unit_nums = C.defaultdict(set)
for l in open(TB / 'v12/unit-links.ndjson'):
    if l.strip():
        u = json.loads(l)
        for p in {u['pin'], *(u.get('src_pins') or [])}: unit_nums[p].update(u['numbers'])
fates = C.Counter(); keep = {}; held = []
def drop(r, why): fates[why] += 1; held.append({'source_key': r['source_key'], 'property_cid': r['property_cid'], 'pin': r['pin'], 'permit_number': r['permit_number'], 'reason': why})
for r in rd(SNAP / 'dates.csv'):
    cid, pin, num = r['property_cid'].strip(), r['pin'].strip(), r['permit_number'].strip()
    if parcel.get(pin) != cid: drop(r, 'pin/property_cid not a local parcel pair'); continue
    if not num: drop(r, 'no permit number'); continue
    ds = {k: r[k].strip() for k in ('application_date', 'issue_date', 'completion_date', 'final_inspection_date')}
    good = {k: v for k, v in ds.items() if ok(v)}
    if not good: drop(r, 'no date on or before the fetch day (undated in the build)'); continue
    k = norm(num)
    if k in dated_v13[cid]: drop(r, 'already dated in v13 (same property + number)'); continue
    if (cid, k) in kept0315: drop(r, 'already added from recheck 0315'); continue
    if num in unit_nums.get(pin, ()): drop(r, 'number of a v13 unit link on this complex (would make the unit link ambiguous)'); continue
    first = good.get('issue_date') or good.get('application_date') or min(good.values())
    key = (cid, k, first)
    if key in keep: drop(r, 'cross-source duplicate within snapshot'); keep[key]['_also'].append(r['source_key']); continue
    keep[key] = {**r, '_good': good, '_also': []}

files = C.defaultdict(list); unmapped = C.Counter(); gain = C.Counter(); undated_in_v13 = 0
for (cid, k, _), r in keep.items():
    jur, fam = FAM[r['source_key']]
    txt = ' '.join(x for x in (r['permit_type'], r['description']) if x and not x.startswith('unknown'))
    typ, act = etype(txt) if txt.strip() else (None, None)
    if txt.strip() and typ is None: unmapped[r['permit_type']] += 1
    if fam == 'dfill_wake_septic': typ, act = None, None  # untyped like v12/v13 septic
    g = r['_good']; num = r['permit_number'].strip()
    if k in held_any[cid]: undated_in_v13 += 1
    gain[r['source_key']] += 1
    method = 'pin_in_source' if r['match_method'] == 'pin' else f"dates-fill {SNAP.name}: {r['match_method']} — {r['source_name']}"
    files[fam].append({'number': num, 'id': f"{num}|{r['pin']}", 'pin': r['pin'], 'method': method, 'type': typ, 'action': act, 'status': status(r['status']),
                       'applied': g.get('application_date'), 'issued': g.get('issue_date'), 'finaled': g.get('final_inspection_date'), 'completed': g.get('completion_date'),
                       'request': request(r), 'provenance': {'source_key': r['source_key'], 'source_name': r['source_name'], 'retrieved_at': r['retrieved_at'],
                       'raw_sha256': r['raw_sha256'], 'match_method': r['match_method'], 'matched_undated_permit_number': r['matched_undated_permit_number'], 'also_in': r['_also']}})
bad = [x['request']['url'] for v in files.values() for x in v if not LEXURL.match(x['request']['url'])]
for fam, v in files.items():
    with open(OUT / f'candidates-{fam}.ndjson', 'w') as f:
        for x in v: f.write(json.dumps(x) + '\n')
with open(OUT / 'dates-held-out.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(held[0].keys())); w.writeheader(); w.writerows(held)
rep = {'snapshot': SNAP.name, 'kept_rows': len(keep), 'held_out': dict(fates), 'kept_by_source': dict(gain),
       'kept_on_permit_v13_holds_undated': undated_in_v13, 'properties': len({c for c, _, _ in keep}),
       'files': {k: len(v) for k, v in files.items()}, 'request_url_pattern_failures': len(bad), 'bad_url_examples': bad[:5],
       'type_null_top': dict(unmapped.most_common(15))}
json.dump(rep, open(OUT / 'dates-report.json', 'w'), indent=1)
print(json.dumps(rep, indent=1))
