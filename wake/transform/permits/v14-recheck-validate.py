#!/usr/bin/env python3
"""v14 (copy of v13-recheck-validate.py; base = published v13 links, dated rows only per owner rule 2026-12-02): validate a Wake permit-recheck handoff snapshot ($MINING_HANDOFF_DIR/wake) against local data and map its valid rows
to premapped candidate files for transform.mjs.

Usage: python3 -I v13-recheck-validate.py <snapshot-dir> <local-csv-dir>
  <local-csv-dir> holds county-parcels.csv (pin,property_cid), v12-parcels.csv, v12-links.csv (property_cid,permit_number,permit_issue_date)
Writes <snapshot-dir>/v13/: validation.json, candidates-recheck-<src>.ndjson, held-out.csv, spotcheck-sample.csv
Decisions: P16 septic-only rows are not permits; D45 (user 11-30) AWS-collected EnerGov rows included; D46 Cary Click2Gov rows included;
README caveat 6 typo rows held out; caveat 7 Harnett foster-home records never loaded; low-confidence matches held out (not strict-rule links).
"""
import csv, json, re, sys, random, collections as C
from pathlib import Path
from urllib.parse import quote

SNAP, LOC = Path(sys.argv[1]), Path(sys.argv[2])
OUT = SNAP / 'v14'; OUT.mkdir(exist_ok=True)
TB = Path(__file__).resolve().parent.parent
src = (TB / 'scripts/v10-candidates.py').read_text(); ns = {'re': re}; i = src.index('ESKIP = re.compile'); j = src.index('SITES = {', i); exec(src[i:j], ns)
etype, ESKIP = ns['etype'], ns['ESKIP']

def rd(p): return list(csv.DictReader(open(p, newline='', encoding='utf-8')))
P, COV, W = rd(SNAP / 'permits.csv'), rd(SNAP / 'coverage.csv'), rd(SNAP / 'worklist.csv')
M = json.load(open(SNAP / 'MANIFEST.json'))
county = {r['pin']: r['property_cid'] for r in rd(LOC / 'county-parcels.csv')}
v12par = {r['pin']: r['property_cid'] for r in rd(LOC / 'v12-parcels.csv')}
parcel = {**v12par, **county}; cid2pin = {v: k for k, v in parcel.items()}  # v14: county parcel's own property wins over a unit property on the same PIN
v12cids = set(v12par.values())

def norm(n):
    """Cross-source permit number: uppercase, drop separators/spaces, strip leading zeros of every digit run.
    Tax-report '00000000000056' -> '56'; assessor '0000038470' -> '38470'; '001332-000920-MC-000338' -> '1332920MC338'."""
    s = re.sub(r'[^0-9A-Z]', '', (n or '').upper())
    return re.sub(r'\d+', lambda m: str(int(m.group())), s)

held = C.defaultdict(set); held_num = C.defaultdict(set)
with open(LOC / 'v12-links.csv', newline='') as f:
    for r in csv.DictReader(f):
        k = norm(r['permit_number']); held[r['property_cid']].add((r['permit_issue_date'] or '', k)); held_num[r['property_cid']].add(k)

rep = {'snapshot': M.get('snapshot_id'), 'final': M.get('final')}
# 1. counts
septic = lambda r: r.get('septic_only_no_number', '').strip().lower() == 'yes'
real = [r for r in P if not septic(r)]
wcids = [r['property_cid'] for r in W]; ccids = [r['property_cid'] for r in COV]
rep['counts'] = {
  'permits_rows': [len(P), M['permit_rows']], 'real_permit_rows': [len(real), M['real_permit_rows']],
  'worklist_rows': [len(W), M['worklist_rows']], 'coverage_rows': [len(COV), 70958],
  'coverage_outcomes': [dict(C.Counter(r['outcome'] for r in COV)), M['coverage_outcomes']],
  'properties_with_first_time_permit': [len({r['property_cid'] for r in real}), M['properties_with_first_time_permit']],
  'coverage_cids_unique': len(set(ccids)) == len(ccids), 'coverage_equals_worklist': set(ccids) == set(wcids),
  'worklist_dupe_cids': len(wcids) - len(set(wcids)),
  'permit_cids_not_in_worklist': len({r['property_cid'] for r in P} - set(wcids))}
bt = C.Counter(); [bt.update([r['town']]) for r in COV if r['outcome'] == 'found']
rep['counts']['by_town_found'] = [dict(bt), M['by_town_found']]
# 2. parcels
def chk(rows, tag):
    bad_cid = sorted({r['property_cid'] for r in rows if r['property_cid'] not in cid2pin})
    bad_pin = sorted({r['pin'] for r in rows if r['pin'] not in parcel})
    mism = sorted({(r['pin'], r['property_cid']) for r in rows if r['pin'] in parcel and parcel[r['pin']] != r['property_cid']})
    return {'cid_missing': bad_cid, 'pin_missing': bad_pin, 'pin_cid_mismatch': mism}
rep['parcels'] = {'worklist': chk(W, 'w'), 'permits': chk(P, 'p')}
# 3. already linked in v12
already = {c for c in set(wcids) if c in v12cids}
wl = {r['property_cid']: r for r in W}
rep['already_had_permit_in_v12'] = {'properties': len(already), 'by_group': dict(C.Counter(wl[c]['group'] for c in already))}
# 6. typos
TYPO = [('217 BEGEN', lambda r: r['issued_date'].startswith('5015') or '5015' in r['issued_date']),
        ('356 DURANTS NECK', lambda r: True), ('1012 MIDVALE', lambda r: '17/784' in r['permit_number'] or '000017' in r['permit_number'])]
typo_rows = []
for a, f in TYPO:
    hits = [r for r in P if a in r['address'].upper() and f(r)]
    typo_rows += [(a, r) for r in hits]
rep['typos'] = [{'flag': a, 'pin': r['pin'], 'address': r['address'], 'permit_number': r['permit_number'], 'issued_date': r['issued_date'], 'source': r['source_name']} for a, r in typo_rows]
typo_ids = {id(r) for _, r in typo_rows}
# 7. Harnett / foster
fost = [r for r in P if re.search(r'FOSTER|FAMILY CARE|GROUP HOME', ' '.join(r[k] for k in ('permit_type', 'permit_subtype', 'description')).upper())]
rep['harnett'] = {'harnett_rows': [{k: r[k] for k in ('pin', 'address', 'town', 'permit_number', 'permit_type', 'description')} for r in P if 'HARNETT' in r['source_name'].upper()],
                  'foster_like_rows': len(fost)}
# 5. breakdowns
def fam(s):
    u = s.upper()
    for k, v in (('CITYVIEW', 'hs_cityview'), ('GEOCIVIX', 'wakeforest_geocivix'), ('(AWS)', None), ('CLICK2GOV', 'cary_click2gov'), ('REAL ESTATE', 'wake_assessor'), ('ASSESSOR', 'wake_assessor'), ('PERMITS OTHER THAN', 'raleigh_trade'),
                 ('CITY OF RALEIGH OPEN DATA - BUILDING', 'raleigh_building'), ('SEPTIC', 'wake_septic'), ('WELLS', 'wake_wells'), ('TAX ADMIN', 'wake_tax_report'),
                 ('FUQUAY', 'esuite_fuquay'), ('APEX ESUITE', 'esuite_apex'), ('APEX MYSERVICES', 'apex_civic_access'), ('GARNER', 'garner_smartgov'),
                 ('WAKE COUNTY BUILDING PERMITS', 'wake_county'), ('HARNETT', 'harnett_trakit')):
        if k in u:
            if v is None: return {'RALEIGH': 'raleigh_portal', 'WAKE COUNTY': 'wake_county_portal', 'MORRISVILLE': 'morrisville_portal'}[u.split(' ENERGOV')[0].strip()]
            return v
    return 'other'
rep['breakdown'] = {'source_family': dict(C.Counter(fam(r['source_name']) for r in P)), 'source_name': dict(C.Counter(r['source_name'] for r in P).most_common()),
                    'match_confidence': dict(C.Counter(r['match_confidence'] for r in P)), 'match_basis': dict(C.Counter(r['match_basis'] for r in P)),
                    'permit_type_top40': dict(C.Counter(r['permit_type'] or '(blank)' for r in real).most_common(40)),
                    'septic_only_rows': sum(map(septic, P)), 'septic_only_properties': len({r['property_cid'] for r in P if septic(r)})}
# 4. dedupe + select
NEVER_ISSUED = {'DENIED', 'RETURNED FOR CORRECTION', 'CLOSED - INCOMPLETE SUBMITTAL', 'SUBMITTALS INCOMPLETE', 'IN REVIEW'}
fates = C.Counter(); keep = {}; held_out = []
def out(r, why): fates[why] += 1; held_out.append({**{k: r[k] for k in ('pin', 'property_cid', 'address', 'town', 'group', 'permit_number', 'issued_date', 'source_name', 'match_basis', 'match_confidence', 'source_url')}, 'reason': why})
for r in P:
    if septic(r): out(r, 'septic_only_no_number (P16)'); continue
    if id(r) in typo_ids: out(r, 'source typo (README caveat 6)'); continue
    if 'HARNETT' in r['source_name'].upper() and fost and r in fost: out(r, 'Harnett foster-home (caveat 7)'); continue
    if r['property_cid'] not in cid2pin or parcel.get(r['pin']) != r['property_cid']: out(r, 'pin/property_cid not a local parcel pair'); continue
    if not r['permit_number'].strip(): out(r, 'no permit number'); continue
    if not r['issued_date'].strip() and r['status'].strip().upper() in NEVER_ISSUED: out(r, 'never-issued application (Denied/Returned/Incomplete/In Review; P35-type)'); continue
    _ds = [d for d in (r['applied_date'], r['issued_date'], r['finaled_date']) if re.fullmatch(r'\d{4}-\d{2}-\d{2}', d.strip() or '') and '1900' <= d[:4] <= '2027']
    if not _ds: out(r, 'undated (owner rule 2026-12-02: dated permits only)'); continue
    if all(d > '2026-11-26' for d in _ds): out(r, 'only date after the build fetch day 2026-11-26 (would be written undated)'); continue
    if r['match_confidence'] == 'low': out(r, 'low confidence match (not a strict-rule link)'); continue
    k = norm(r['permit_number'])
    if (r['issued_date'], k) in held[r['property_cid']] or (not r['issued_date'] and k in held_num[r['property_cid']]): out(r, 'already held in v12 (same property+date+number)'); continue
    key = (r['property_cid'], r['issued_date'], k)
    if key in keep:
        out(r, 'cross-source duplicate within snapshot'); keep[key]['_also'].append(r['source_name']); continue
    keep[key] = {**r, '_also': []}
rep['selection'] = {'kept_rows': len(keep), 'held_out': dict(fates)}
# gains
gain = {}
for (cid, _, _), r in keep.items():
    if cid not in v12cids: gain.setdefault(cid, r)
g_t, g_g = C.Counter(r['town'] for r in gain.values()), C.Counter(r['group'] for r in gain.values())
aws = {cid for cid, r in gain.items() if fam(r['source_name']).endswith('_portal')}
only_aws = {cid for cid in aws if all(fam(x['source_name']).endswith('_portal') for (c, _, _), x in keep.items() if c == cid)}
base, den = 399199, 457897
tg = C.defaultdict(C.Counter); tga = C.defaultdict(C.Counter)
for cid, r in gain.items():
    tg[r['town']][r['group']] += 1
    if cid in only_aws: tga[r['town']][r['group']] += 1
with open(OUT / 'kept.csv', 'w', newline='') as f:
    cols = ['pin', 'property_cid', 'address', 'town', 'group', 'permit_number', 'permit_type', 'issued_date', 'source_name', 'source_url', 'captured_at', 'match_basis', 'match_confidence']
    w = csv.writer(f); w.writerow(cols + ['family', 'first_time', 'also_in'])
    for r in keep.values(): w.writerow([r[c] for c in cols] + [fam(r['source_name']), r['property_cid'] in gain, ' | '.join(r['_also'])])
rep['gains_by_town_group'] = {t: dict(v) for t, v in tg.items()}; rep['gains_only_D45_by_town_group'] = {t: dict(v) for t, v in tga.items()}
rep['gains_by_family'] = dict(C.Counter(fam(r['source_name']) for r in gain.values()))
rep['gains'] = {'first_time_properties': len(gain), 'by_town': dict(g_t.most_common()), 'by_group': dict(g_g),
                'existing_v12_properties_gaining_permits': len({c for c, _, _ in keep} & v12cids),
                'first_time_only_via_aws_energov_D45': len(only_aws),
                'coverage_before': f'{base:,} / ~{den:,} = {100*base/den:.2f}%', 'coverage_after': f'{base+len(gain):,} / ~{den:,} = {100*(base+len(gain))/den:.2f}%',
                'coverage_after_without_D45': f'{base+len(gain)-len(only_aws):,} = {100*(base+len(gain)-len(only_aws))/den:.2f}%'}
# map
STAT = {'FINALED': 'Completed', 'FINAL': 'Completed', 'COMPLETED': 'Completed', 'CLOSED': 'Completed', 'ISSUED': 'Permitted', 'ACTIVE': 'Permitted', 'OPEN': 'Permitted',
        'APPROVED': 'Permitted', 'VOID': 'Cancelled', 'VOIDED': 'Cancelled', 'CANCELLED': 'Cancelled', 'CANCELED': 'Cancelled', 'WITHDRAWN': 'Cancelled', 'EXPIRED': None,
        'PENDING': 'Planned', 'APPLIED': 'Planned', 'IN REVIEW': 'Planned', 'HOLD': 'OnHold', 'ON HOLD': 'OnHold'}
def status(s):
    u = (s or '').strip().upper()
    for k, v in STAT.items():
        if u == k or u.startswith(k + ' ') or u.endswith(' ' + k): return v
    return None
def iso(d): return d if re.fullmatch(r'\d{4}-\d{2}-\d{2}', d or '') and '1900' <= d[:4] <= '2027' else None

from urllib.parse import urlsplit, parse_qs, quote as _uq
LEXURL = re.compile(r'^https?://[a-zA-Z0-9.-]+(:[0-9]+)?(/[#a-zA-Z0-9._%-]+)*$')
def req(u):
    """source_http_request as the lexicon wants it (same as sources.mjs reqFromUrl): query -> multiValueQueryString,
    Wayback replay links -> the v12 'id_/host/path' form, other path characters percent-encoded."""
    m = re.match(r'^https?://web\.archive\.org/web/(\d+)(?:id_)?/(?:https?://)?(.*)$', u)
    if m:
        ts, rest = m.groups(); sp = urlsplit('http://' + rest)
        out = {'method': 'GET', 'url': f"https://web.archive.org/web/{ts}id_/{sp.hostname}{_uq(sp.path or '/', safe='/._%-')}".rstrip('/')}
    else:
        sp = urlsplit(u); path = _uq(sp.path, safe='/._%-')
        frag = ('/#' + sp.fragment.lstrip('/')) if sp.fragment and re.fullmatch(r'[/a-zA-Z0-9._%-]+', sp.fragment) else ''
        out = {'method': 'GET', 'url': (f"{sp.scheme}://{sp.netloc}{path}".rstrip('/') + frag.replace('//', '/'))}
    q = urlsplit(u if not m else 'http://' + m.group(2)).query
    if q: out['multiValueQueryString'] = {k: v for k, v in parse_qs(q, keep_blank_values=True).items()}
    return out
def url(u):
    u = (u or '').strip()
    return u if u.startswith('http') else None
files = C.defaultdict(list); unmapped = C.Counter(); nourl = 0
for (cid, _, k), r in keep.items():
    txt = ' '.join(x for x in (r['permit_type'], r['permit_subtype'], r['description']) if x)
    typ, act = etype(txt) if txt.strip() else (None, None)
    if txt.strip() and typ is None: unmapped[r['permit_type']] += 1
    u = url(r['source_url'])
    if fam(r['source_name']) == 'wake_septic': typ, act = None, None  # no septic type in the lexicon (P16 open); untyped like v12
    if fam(r['source_name']) == 'wake_wells': typ, act = 'WellPermit', None
    if not u: nourl += 1; continue
    s = fam(r['source_name'])
    method = f"handoff recheck {M.get('snapshot_id')}: {r['match_basis']}/{r['match_confidence']} — {r['source_name']}" + (' (D45: AWS-collected, user-approved 2026-11-30)' if s.endswith('_portal') else '') + (' (D46)' if s == 'cary_click2gov' else '') + (' (D45 extended to CityView via AWS; P49)' if s == 'hs_cityview' else '')
    files[s].append({'number': r['permit_number'].strip(), 'id': f"{r['permit_number'].strip()}|{r['pin']}", 'pin': r['pin'], 'method': method if r['match_basis'] != 'pin' else 'pin_in_source',
                     'type': typ, 'action': act, 'status': status(r['status']), 'applied': iso(r['applied_date']), 'issued': iso(r['issued_date']), 'finaled': iso(r['finaled_date']),
                     'request': req(u),
                     'provenance': {k2: r[k2] for k2 in ('source_name', 'source_url', 'captured_at', 'match_basis', 'match_confidence')} | {'also_in': r['_also']}})
bad_url = [x['request']['url'] for rows in files.values() for x in rows if not LEXURL.match(x['request']['url'])]
rep['mapping'] = {'request_url_pattern_failures': len(bad_url), 'bad_url_examples': bad_url[:5], 'files': {k: len(v) for k, v in files.items()}, 'dropped_no_url': nourl, 'type_null_by_eskip': dict(unmapped.most_common(20))}
for s, rows in files.items():
    with open(OUT / f'candidates-recheck-{s}.ndjson', 'w') as f:
        for x in rows: f.write(json.dumps(x) + '\n')
with open(OUT / 'held-out.csv', 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(held_out[0].keys())); w.writeheader(); w.writerows(held_out)
# spot-check sample
random.seed(20261202)
hi = [r for r in keep.values() if r['match_confidence'] == 'high' and url(r['source_url'])]
samp = random.sample(hi, min(20, len(hi)))
with open(OUT / 'spotcheck-sample.csv', 'w', newline='') as f:
    w = csv.writer(f); w.writerow(['pin', 'address', 'permit_number', 'issued_date', 'source_name', 'source_url'])
    for r in samp: w.writerow([r['pin'], r['address'], r['permit_number'], r['issued_date'], r['source_name'], r['source_url']])
json.dump(rep, open(OUT / 'validation.json', 'w'), indent=1, default=list)
print(json.dumps({k: rep[k] for k in ('counts', 'already_had_permit_in_v12', 'selection', 'gains', 'mapping')}, indent=1, default=list)[:9000])
print('parcels', {t: {k: len(v) for k, v in d.items()} for t, d in rep['parcels'].items()}, 'typos', len(rep['typos']), 'harnett', rep['harnett'])
