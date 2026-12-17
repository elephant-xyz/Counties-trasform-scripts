"""Build PERMIT_BULK_DIR snapshots for Fort Worth (C36) and Dallas (C20) from the
open-data bulk files. Link rule v1: a source permit is linked to a DCAD property only
when DCAD's own certified permit record carries the same permit number (exact, case-
folded; Dallas also tries the base number before '_') on exactly one DCAD pID.
Address matches are NOT links; they are written to unlinked-candidates.jsonl with a reason.
No dates are synthesized: raw source date strings are kept as-is."""
import csv, json, re, hashlib, collections, sys, os, datetime
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW = os.path.join(BASE, 'raw'); OUT = os.path.join(BASE, 'bulk')
DCAD = os.path.join(BASE, 'work', 'dcad-c36-c20.jsonl')
PROPS = json.load(open(os.path.join(BASE, 'work', 'dcad-props-c36-c20.json')))
def norm(s): return re.sub(r'\s+', ' ', (s or '').upper().strip())
def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()
dcad = collections.defaultdict(lambda: collections.defaultdict(set))
for l in open(DCAD):
    x = json.loads(l)
    if x['permitNumber']: dcad[x['issuer']][x['permitNumber'].strip().upper()].add(str(x['pID']))
def addr_index(code):
    idx = collections.defaultdict(set)
    for p in PROPS[code]:
        if p['situsStreetNumb'] and p['situsStreetName']:
            idx[' '.join(v for v in [norm(p['situsStreetNumb']), norm(p['situsStreetPrefix']), norm(p['situsStreetName']), norm(p['situsStreetSuff'])] if v)].add(p['pid'])
    return idx
def run(jur, code, files, pn_field, addr_fn, keys_fn, source_system):
    d = os.path.join(OUT, jur); os.makedirs(d, exist_ok=True)
    idx = addr_index(code); st = collections.Counter()
    lp = os.path.join(d, 'linked-permits.jsonl'); up = os.path.join(d, 'unlinked-candidates.jsonl')
    with open(lp, 'w') as L, open(up, 'w') as U:
        for fn in files:
            src = os.path.basename(fn); fsha = sha(fn)
            for i, r in enumerate(csv.DictReader(open(fn, encoding='utf-8-sig', newline=''))):
                raw_pn = r[pn_field]; pids = set(); rule = None
                for k, rl in keys_fn(raw_pn.strip().upper()):
                    if k in dcad[code]: pids = dcad[code][k]; rule = rl; break
                a = addr_fn(r); apids = idx.get(a, set()) if a else set()
                if len(pids) == 1:
                    st['linked'] += 1
                    L.write(json.dumps({'parcel_identifier': next(iter(pids)), 'parcel_identifier_kind': 'dcad_prop_id', 'link_rule': rule, 'link_rule_version': 'v1',
                        'source_system': source_system, 'source_record_key': raw_pn, 'source_file': src, 'source_file_sha256': fsha, 'source_row': i + 2, 'raw': r}) + '\n')
                elif len(pids) > 1:
                    st['unlinked_dcad_multi_pid'] += 1
                    U.write(json.dumps({'reason': 'dcad_permit_number_on_multiple_pids', 'candidate_pids': sorted(pids), 'source_record_key': raw_pn, 'source_file': src, 'source_row': i + 2}) + '\n')
                elif apids:
                    st['unlinked_address_candidate' + ('_unique' if len(apids) == 1 else '_ambiguous')] += 1
                    U.write(json.dumps({'reason': 'situs_address_match_only_not_a_link', 'candidate_pids': sorted(apids), 'source_record_key': raw_pn, 'source_file': src, 'source_row': i + 2}) + '\n')
    summ = {'jurisdictionKey': jur, 'routeKey': f'{jur}-opendata-bulk', 'adapterKey': 'opendata-bulk-snapshot', 'dcadIssuerCode': code,
            'snapshotSha256': sha(lp), 'sourceFiles': [{'file': os.path.basename(f), 'sha256': sha(f)} for f in files],
            'linkRule': 'exact DCAD certified permit number -> single DCAD pID (v1); address matches never linked', 'counts': dict(st),
            'completedAt': datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}
    json.dump(summ, open(os.path.join(d, 'summary.json'), 'w'), indent=2); print(jur, dict(st))
run('fort-worth', 'C36', [os.path.join(RAW, 'fortworth-development-permits.csv')], 'Permit_No',
    lambda r: ' '.join(v for v in [norm(r['Addr_No']), norm(r['Direction']), norm(r['Street_Name']), norm(r['Street_Suffix'])] if v) if r['Addr_No'] and r['Street_Name'] else '',
    lambda pn: [(pn, 'exact_permit_number')], 'cfw-arcgis-d2740f4d746b4bfaa03e25de0376238b')
dfiles = [os.path.join(RAW, f'dallas-building-permits-{i}.csv') for i in ['azf5-sdcr', 'fs84-rv8z', 'rzm4-tcqx', 'w2uy-zn9f', 'e7gq-4sah']]
run('dallas', 'C20', dfiles, 'Permit Number', lambda r: re.sub(r',.*$', '', norm(r['Street Address'])),
    lambda pn: [(pn, 'exact_permit_number'), (pn.split('_')[0], 'dallas_base_before_underscore')], 'dallas-socrata')
