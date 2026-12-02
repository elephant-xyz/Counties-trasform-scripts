#!/usr/bin/env python3
"""Town of Garner permits (v4): map the parsed SmartGov "Permit Detail Statistics" cases (garner-parse.py ->
track-b/garner/rows.ndjson) to property_improvement fields, link each to a Wake parcel BY ADDRESS ONLY (the report has
no PIN), and dedupe against the Wake County permits already in the v3 superset.

Output (track-b/garner/): permits.ndjson (one mapped, linked permit per line, read by transform.mjs --garner),
skipped.ndjson, garner-report.json.
Usage: garner-build.py            (paths are fixed; reads only local files)

Rules
- source_http_request: the exact report URL opened by hand for that file (EXPORT-LINKS.md), method GET.
- One record per case number. A number printed more than once with identical content is one case; a number printed
  with different content (number reused for another case) is skipped as ambiguous.
- 2023 migration artefact: legacy 7-digit cases carried into SmartGov at go-live print "Submitted 01/01/2023" with
  "Total Days 1425" (or a negative/zero count). 01/01/2023 is the migration date, not the application date: for these
  cases no dates are written (number, type, status and address are kept).
- Address linking (same rule as Holly Springs, approved 2026-11-26): normalised address key (track-d/scripts/addrkey.py),
  full key first, loose key fallback, ZIP narrows when it leaves a candidate; accept a match to exactly one property,
  or to one PIN shared by several properties (condo), linked at parcel level. PIN must be a published county parcel.
- Dedupe against Wake County permits: same parcel and same permit number, or same parcel and same issue date or
  same application date -> skipped as duplicate_of_wake_county_permit (the Wake County record stays).
"""
import csv, gzip, json, re, sys, collections as C
from pathlib import Path
from urllib.parse import urlsplit, parse_qsl

TB = Path(__file__).resolve().parent.parent
G = TB / 'garner'; TD = TB.parent / 'track-d'
FETCH_DAY = '2026-11-27'

# ---- address key (Track D) ----
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]
_ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']

# ---- case types -> (improvement_type, improvement_action) ----
TYPE = {
    'RESIDENTIAL NEW BUILDING OR STRUCTURE': ('ResidentialConstruction', 'New'),
    'COMMERCIAL NEW BUILDING': ('CommercialConstruction', 'New'),
    'COMMERCIAL EXISTING BUILDING OR STRUCTURE': ('CommercialConstruction', None),
    'STRUCTURES': ('GeneralBuilding', None),            # REBP- numbers: ResidentialConstruction (below)
    'TRADES OR CHANGE OUT': ('GeneralBuilding', None),  # trade named only in some descriptions (below)
    'SOLAR, EV OR GENERATOR': ('Electrical', None),     # Solar when the description says so (below)
    'FIRE CONSTRUCTION PERMIT': ('FireProtectionSystem', None),
    'AUTO FIRE SUPPRESSION- DO NOT USE': ('FireProtectionSystem', None),
    'DEMOLITION': ('Demolition', 'Remove'),
    'ZCP - FENCE': ('Fencing', None),
    'ZCP - ACCESSORY STRUCTURE': ('GeneralBuilding', None),
    'DRIVEWAY PERMIT': ('DrivewayPermit', None),
    'MAJOR ENCROACHMENT': ('RightOfWayPermit', None),
    'MINOR ENCROACHMENT': ('RightOfWayPermit', None),
    'CONSTRUCTION WITH DRAWINGS': ('SiteDevelopment', None),
    'CONSTRUCTION WO DRAWINGS': ('SiteDevelopment', None),
    'CONSTRUCTION MODIFICATION': ('SiteDevelopment', None),
    'AS BUILT': ('SiteDevelopment', None),
    'AS BUILT - SCM': ('SiteDevelopment', None),
    'AS BUILT - INFRASTRUCTURE': ('SiteDevelopment', None),
}
# Not property improvements (planning, zoning, licensing, events, services): skipped, counted by type.
SKIP_TYPES = {
    'ADDITIONAL TRASH/RECYCLING CAN', 'ZONING VERIFICATION LETTER', 'SIGN', 'TEMPORARY SIGN PERMIT', 'TEMP CONSTRUCTION SIGN',
    'ANNEXATION PETITION', 'CONDITIONAL REZONING TIER 1', 'CONDITIONAL REZONING TIER 2', 'GENERAL DISTRICT REZONING',
    'SITE PLAN', 'PLAN MODIFICATION', 'PRE-APPLICATION CONFERENCE', 'FINAL PLAT - EXEMPT/EASEMENTS', 'FINAL PLAT - MAJOR SUBDIVISION',
    'FINAL PLAT - MINOR', 'MAJOR SUBDIVISION', 'VARIANCE', 'SPECIAL USE PERMIT', 'SPECIAL USE ADD ON', 'ZONING TEXT AMENDMENT',
    'WRITTEN INTERPRETATION', 'ADMINISTRATIVE APPEAL', 'ZCP - GENERAL', 'ZCP - HOME OCCUPATION', 'ZCP - BACKYARD HEN',
    'TEMPORARY USE PERMIT', 'TENTS AND CANOPIES - DO NOT USE', 'TEMPORARY TRAILER PERMIT', 'HAZARDOUS MATERIALS - DO NOT USE',
    'EXPLOSIVES/FIREWORKS/BLASTING', 'CHANGE OF TENANT', 'USE', 'FLOODPLAIN DEVELOPMENT', 'BOARDING UP RESIDENTIAL HOME',
}
STATUS = {
    '7. CLOSED': 'Completed', '7. CERTIFICATE OF OCCUPANCY': 'Completed', '6. FINALED': 'Completed',
    '6. FINALED - CONDITIONS PENDING': 'InProgress', '6. OPEN CHILD PERMITS': 'InProgress',
    '5. ISSUED': 'Permitted', '5. RE-ISSUED': 'Permitted',
    '4. READY TO ISSUE': 'Planned', '4. READY TO ISSUE - FEES PENDING': 'Planned', '4. WAITING ON CHILD APPLICATION S': 'Planned',
    '3. APPROVED': 'Planned', '2. IN REVIEW': 'Planned', '2. RESUBMITTAL REQUIRED': 'Planned', '2. MEETING DATE SELECTION REQUIRED': 'Planned',
    '1. SUBMITTED FOR COMPLETENE SS REVIEW': 'Planned', '1. ADDITIONAL INFORMATION REQUESTED': 'Planned', '1. SCHEDULING CONFIRMATIO N': 'Planned',
    '0. INCOMPLETE SUBMITTAL': 'Planned',
    '8. CANCELLED': 'Cancelled', '8. WITHDRAWN': 'Cancelled', '8. ADMINISTRATI VELY WITHDRAWN': 'Cancelled',
    '9. EXPIRED': None,  # no lexicon status
}
NOT_SUBMITTED = '0. NOT SUBMITTED'  # an application never submitted: no permit


def refine(ct, number, desc):
    t, a = TYPE[ct]; d = (desc or '').upper()
    if ct == 'STRUCTURES' and number.startswith('REBP-'): t = 'ResidentialConstruction'
    if ct == 'TRADES OR CHANGE OUT':
        if re.search(r'\bHVAC\b|HEAT PUMP|AIR HANDLER|FURNACE|\bA/?C\b', d): t = 'MechanicalHVAC'
        elif re.search(r'WATER HEATER', d): t = 'Plumbing'
        elif re.search(r'GENERATOR|ELECTRICAL|SERVICE UPGRADE|PANEL', d): t = 'Electrical'
        if t != 'GeneralBuilding' and re.search(r'CHANGE ?OUT|REPLAC', d): a = 'Replacement'
    if ct == 'SOLAR, EV OR GENERATOR' and re.search(r'SOLAR|\bPV\b|PHOTOVOLTAIC', d): t = 'Solar'
    return t, a


def iso(d):
    if not d: return None
    m, dd, y = d.split('/'); return f'{y}-{m}-{dd}'


def request_for(url):
    u = urlsplit(url); mv = {}
    for k, v in parse_qsl(u.query, keep_blank_values=True): mv.setdefault(k, []).append(v)
    return {'method': 'GET', 'url': f'{u.scheme}://{u.netloc}{u.path}', 'multiValueQueryString': mv}


def export_links():
    txt = (G / 'EXPORT-LINKS.md').read_text(); out = {}
    for m in re.finditer(r'\*\*(\d{4})\*\* → `(garner-\d{4}\.pdf)`: \[full year\]\((https://[^)]+)\)', txt): out[m.group(2)] = m.group(3)
    for m in re.finditer(r'^- (garner-2023-q\d\.pdf): (https://\S+)$', txt, re.M): out[m.group(1)] = m.group(2)
    return out


def street_and_zip(addr):
    lines = list(addr or []); zip_ = None
    if lines and re.search(r',\s*NC\s+\d{5}$', lines[-1]):
        z = re.search(r'(\d{5})$', lines[-1]).group(1); zip_ = None if z == '00000' else z; lines = lines[:-1]
    return ' '.join(lines) or None, zip_


def main():
    links = export_links()
    rows = [json.loads(l) for l in open(G / 'rows.ndjson')]
    skipped, tally = [], C.Counter()
    def skip(reason, r, **kw):
        tally[reason] += 1; skipped.append({'reason': reason, 'number': r['number'], 'case_type': r['case_type'], 'file': r['file'], 'page': r['page'], **kw})

    # one case per number
    by = C.defaultdict(list)
    for r in rows: by[r['number']].append(r)
    cases, dup_identical = [], 0
    for n, v in by.items():
        sig = {json.dumps({k: x[k] for k in ('case_type', 'status', 'addr', 'desc', 'dates')}, sort_keys=True) for x in v}
        if len(sig) > 1:
            skip('number_printed_for_several_different_cases', v[0], printed=len(v)); continue
        dup_identical += len(v) - 1
        cases.append(sorted(v, key=lambda x: (x['file'], x['page']))[0])  # cite the first file/page that prints it

    # county address index (county superset keys), restricted to published county parcels (as v3)
    published = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
    full, loose = C.defaultdict(list), C.defaultdict(list)
    with open(TD / 'work/county_keys.csv', newline='') as f:
        for c in csv.DictReader(f):
            if not c['k_full']: continue
            e = (c['pin'], c['property_cid'], c['zip'] or None)
            full[c['k_full']].append(e); loose[c['k_loose']].append(e)

    def match(street, zip_):
        kf, kl, _ = addr_key(street) if street else (None, None, None)
        if not kf or kf.split()[0] == '0': return None, 'no_usable_address', None
        cand, how = full.get(kf), 'full'
        if not cand: cand, how = loose.get(kl), 'loose'
        if not cand: return None, 'no_match', None
        if zip_ and any(z == zip_ for _, _, z in cand): cand = [e for e in cand if e[2] == zip_]
        pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
        if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property'), how
        return None, 'ambiguous_multi_pin', how

    # Wake County permits by parcel (pin in source + v3 links), for dedupe
    v3links = json.load(open(TB / 'work/links-v3.json')).get('wake_county', {})
    from datetime import datetime, timezone, timedelta
    ny = lambda ms: None if ms is None else (datetime.fromtimestamp(ms / 1000, timezone.utc).date().isoformat() if ms % 86400000 == 0 else (datetime.fromtimestamp(ms / 1000, timezone.utc) - timedelta(hours=5)).date().isoformat())
    wc = C.defaultdict(list)
    with gzip.open(TB / 'src/wake-county/rows.ndjson.gz', 'rt') as f:
        for l in f:
            a = json.loads(l)['attributes']; num = (a['PERMIT_NUMBER'] or '').strip()
            pin = (a['PIN'] or '').strip() or (v3links.get(num) or {}).get('pin')
            if pin: wc[pin].append((num, ny(a['APPLICATION_DATE']), ny(a['ISSUE_DATE'])))

    out, link_cls, by_type, by_status, migrated = [], C.Counter(), C.Counter(), C.Counter(), C.Counter()
    skipped_types = C.Counter(); unmapped = C.Counter()
    for r in cases:
        ct = r['case_type']
        if ct in SKIP_TYPES: skipped_types[ct] += 1; skip('case_type_not_a_property_improvement', r); continue
        if ct not in TYPE: unmapped[ct] += 1; skip('unmapped_case_type', r); continue
        if r['status'] == NOT_SUBMITTED: skip('application_not_submitted', r); continue
        if r['status'] not in STATUS: skip('unknown_status', r, status=r['status']); continue
        t, a = refine(ct, r['number'], r['desc'])
        d = r['dates']
        is_mig = r['file'] == 'garner-2023-q1.pdf' and d.get('submitted') == '01/01/2023' and r['number'].isdigit()
        if is_mig:
            migrated['legacy_case_dates_not_written'] += 1
            migrated[f"total_days={r['stats'].get('total_days')}" if r['stats'].get('total_days') in (1425, 0) else 'total_days=other'] += 1
            applied = issued = None
        else:
            applied, issued = iso(d.get('submitted')), iso(d.get('issued'))
        fut = 0
        if applied and applied > FETCH_DAY: applied = None; fut += 1
        if issued and issued > FETCH_DAY: issued = None; fut += 1
        street, zip_ = street_and_zip(r['addr'])
        pin, cls, how = match(street, zip_)
        link_cls[cls] += 1
        if not pin: skip('no_single_address_match', r, address=street, zip=zip_, cls=cls); continue
        if pin not in published: skip('linked_pin_not_in_published_county_group', r, pin=pin); continue
        dups = [w for w in wc.get(pin, []) if w[0] == r['number'] or (issued and w[2] == issued) or (applied and w[1] == applied)]
        if dups: skip('duplicate_of_wake_county_permit', r, pin=pin, wake_county=dups[0][0]); continue
        by_type[f'{ct} -> {t}' + (f'/{a}' if a else '')] += 1; by_status[f"{r['status']} -> {STATUS[r['status']]}"] += 1
        out.append({'number': r['number'], 'pin': pin, 'method': f'address only ({cls}, {how} key)', 'type': t, 'action': a,
                    'status': STATUS[r['status']], 'applied': applied, 'issued': issued, 'request': request_for(links[r['file']]),
                    'file': r['file'], 'page': r['page'], 'case_type': ct, 'address': street, 'zip': zip_, 'migrated': is_mig, 'future_dates_dropped': fut})
    with open(G / 'permits.ndjson', 'w') as f:
        for x in out: f.write(json.dumps(x) + '\n')
    with open(G / 'skipped.ndjson', 'w') as f:
        for x in skipped: f.write(json.dumps(x) + '\n')
    years = C.Counter((x['issued'] or x['applied'] or '')[:4] or 'undated' for x in out)
    rep = {'printed_rows': len(rows), 'unique_case_numbers': len(by), 'identical_reprints_collapsed': dup_identical, 'cases': len(cases),
           'written': len(out), 'skipped': dict(tally), 'skipped_case_types': dict(skipped_types.most_common()), 'unmapped_case_types': dict(unmapped),
           'address_match_of_improvement_cases': dict(link_cls), 'mapped_types': dict(by_type.most_common()), 'mapped_status': dict(by_status.most_common()),
           'migration_artefact': dict(migrated), 'written_by_year': dict(sorted(years.items())), 'files_cited': len({x['file'] for x in out}),
           'distinct_parcels': len({x['pin'] for x in out})}
    json.dump(rep, open(G / 'garner-report.json', 'w'), indent=1)
    print(json.dumps(rep, indent=1))


if __name__ == '__main__':
    main()
