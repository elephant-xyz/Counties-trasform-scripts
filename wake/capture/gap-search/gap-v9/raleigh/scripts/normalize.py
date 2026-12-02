"""Normalize Raleigh gap-v9 retrievals into one permit per line (permits.ndjson), keeping only
permits whose number is NOT already held (held = Raleigh Building Permits export rows.json +
Permits Other Than Buildings rows.ndjson.gz in track-b, read only).
Personal names (inspection contact first/last name, inspector) are left out of the output; they stay
only in the raw responses. Housing/code-enforcement cases (HC, PN, ZV, UFH, HS, [Auto]) are kept in a
separate file because they are not building permits.
usage: python3 -I normalize.py <raleigh_dir> <held_permitnums.txt>"""
import json, sys, re, math, time, pathlib, collections
D = pathlib.Path(sys.argv[1]); held = set(open(sys.argv[2]).read().split())
CODE = {'HC', 'PN', 'PNV/ABV', 'ZV', 'UFH', 'HS', '[Auto]'}
TYPE = {'HVACR': 'HVAC replacement (residential)', 'HVACNR': 'HVAC replacement (non-residential)',
        'COMBO': 'Combination trade permit', 'DEMO': 'Demolition', 'ZONE': 'Zoning permit',
        'SC': 'Stormwater control', 'INFRA': 'Infrastructure (DSENG)', 'PU': 'Public utility tap/connection',
        'UF': 'Urban forestry', 'WCB': 'Watercourse buffer', 'COA': 'Certificate of appropriateness',
        'BLDR': 'Building (residential)', 'BLDNR': 'Building (non-residential)', 'ELR': 'Electrical (residential)',
        'ELNR': 'Electrical (non-residential)', 'PLMR': 'Plumbing (residential)', 'PLMNR': 'Plumbing (non-residential)',
        'MER': 'Mechanical (residential)', 'MECHR': 'Mechanical (residential)', 'MECHNR': 'Mechanical (non-residential)'}
def prefix(n):
    if re.match(r'^\d{6}-\d{6}-[A-Z]{2}-\d+$', n): return 'LEGACY-' + n.split('-')[2]
    return re.sub(r'[-0-9].*', '', n) or n
def merc(x, y):
    return round(x / 6378137 * 180 / math.pi, 7), round((2 * math.atan(math.exp(y / 6378137)) - math.pi / 2) * 180 / math.pi, 7)
def day(v):
    if isinstance(v, (int, float)) and v and v > 10**11: return time.strftime('%Y-%m-%d', time.gmtime(v / 1000))
    return str(v)[:10] if v else None
out = open(D / 'permits.ndjson', 'w'); code_out = open(D / 'code-cases-not-permits.ndjson', 'w')
stats = collections.Counter()
# 1. layer deltas (full permit rows)
for sub, layer in [('arcgis-trade-delta-since-20261126', 'Permits_Other_Than_Buildings'), ('arcgis-building-permits-delta-since-20261127', 'Building_Permits')]:
    for l in open(D / sub / 'records.ndjson'):
        r = json.loads(l); a = r['attributes']; n = str(a.get('permitnum'))
        if n in held: stats['delta_already_held'] += 1; continue
        g = r.get('geometry') or {}
        out.write(json.dumps({'permit_number': n, 'permit_type': a.get('permittype'), 'work_class': a.get('workclass'),
            'description': a.get('description') or a.get('proposedworkdescription'), 'status': a.get('statuscurrent'),
            'applied_date': a.get('applieddate'), 'issued_date': a.get('issueddate'), 'completed_date': a.get('coissueddate'),
            'address': a.get('originaladdressfull') or ' '.join(x for x in [a.get('originaladdress1'), a.get('originaladdress2')] if x),
            'pin': a.get('pin'), 'lon': g.get('x'), 'lat': g.get('y'), 'contractor_company': a.get('contractorcompanyname'),
            'contractor_license_printed': a.get('contractorlicnum'), 'evidence': 'permit record', 'source_layer': r['source_layer'],
            'source_object_id': a.get('OBJECTID'), 'request': r['request'], 'raw_file': f'{sub}/raw/{r["raw_page"]}'}) + '\n')
        stats['delta_' + layer] += 1
# 2. inspection snapshots: group inspections by LinkNumber (the EnerGov permit/case number)
loc = {}
for l in open(D / 'arcgis-inspection-schedule-public-locations/records.ndjson'):
    r = json.loads(l); loc[r['attributes']['GlobalID'].strip('{}').lower()] = ((r.get('geometry') or {}).get('x'), (r.get('geometry') or {}).get('y'))
for l in open(D / 'agol-inspection-schedule-fgdb/parsed/Inspection_Locations.ndjson'):
    r = json.loads(l)
    if r.get('x') is not None: loc[r['GlobalID'].strip('{}').lower()] = merc(r['x'], r['y'])
snap = [('arcgis-inspection-schedule-public', 'https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Inspection_Schedule_Public/FeatureServer/1', 'arcgis'),
        ('arcgis-daily-inspector-schedule', 'https://services.arcgis.com/v400IkDOw1ad7Yad/arcgis/rest/services/Daily_Inspector_Schedule/FeatureServer/0', 'arcgis'),
        ('agol-inspection-schedule-fgdb', 'https://www.arcgis.com/sharing/rest/content/items/c3af83f6149148a7aa94062e303424fb/data', 'fgdb')]
perm = collections.OrderedDict()
for sub, src, kind in snap:
    f = D / sub / ('records.ndjson' if kind == 'arcgis' else 'parsed/Inspections.ndjson')
    for l in open(f):
        r = json.loads(l); a = r['attributes'] if kind == 'arcgis' else r
        n = str(a.get('LinkNumber') or '').strip()
        if not n: continue
        g = (r.get('geometry') or {}) if kind == 'arcgis' else {}
        ll = (g.get('x'), g.get('y')) if g.get('x') is not None else loc.get(str(a.get('LocationGUID') or '').strip('{}').lower(), (None, None))
        p = perm.setdefault(n, {'permit_number': n, 'prefix': prefix(n), 'address': a.get('Address'), 'lon': ll[0], 'lat': ll[1],
                                'contractor_company': a.get('ContactCompanyName') or None, 'inspections': [], 'requests': set(), 'sources': set()})
        if p['lon'] is None and ll[0] is not None: p['lon'], p['lat'] = ll
        p['inspections'].append({'type': a.get('InspectionType'), 'status': a.get('InspectionStatus'), 'completed': a.get('IsCompleted'),
                                 'scheduled': day(a.get('Scheduled')) or day(a.get('created_date') or a.get('CreationDate'))})
        p['requests'].add(r.get('request') or src); p['sources'].add(src)
for n, p in perm.items():
    if n in held: stats['inspection_permit_already_held'] += 1; continue
    ds = sorted(i['scheduled'] for i in p['inspections'] if i['scheduled'])
    rec = {'permit_number': n, 'permit_type': TYPE.get(p['prefix'], p['prefix']), 'prefix': p['prefix'],
           'status': (p['inspections'][-1]['type'] or '') + ' / ' + (p['inspections'][-1]['status'] or ''),
           'applied_date': None, 'issued_date': None, 'first_inspection_date': ds[0] if ds else None, 'last_inspection_date': ds[-1] if ds else None,
           'year_in_number': (re.search(r'-(\d{4})$', n) or [None, None])[1], 'address': p['address'], 'pin': None,
           'lon': p['lon'], 'lat': p['lat'], 'contractor_company': p['contractor_company'], 'inspections': p['inspections'],
           'evidence': 'inspection schedule (permit number + inspection; no permit record)', 'sources': sorted(p['sources']), 'request': sorted(p['requests'])}
    if p['prefix'] in CODE or n.startswith('HS-') or n.startswith('HC-'):
        code_out.write(json.dumps(rec) + '\n'); stats['code_case'] += 1
    else:
        out.write(json.dumps(rec) + '\n'); stats['inspection_permit_new'] += 1; stats['new_prefix_' + p['prefix']] += 1
print(json.dumps(stats, indent=1))
