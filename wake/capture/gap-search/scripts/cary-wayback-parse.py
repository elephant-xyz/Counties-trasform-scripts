"""Parse Cary Wayback snapshot CSVs (permit-applications and permit-inspections) into one-permit-per-line NDJSON.
Newest snapshot wins for a permit; every snapshot that contained it is listed. usage: cary-wayback-parse.py <dir> <kind: applications|inspections>"""
import csv, gzip, json, sys, pathlib, io
csv.field_size_limit(10**9)
d = pathlib.Path(sys.argv[1]); kind = sys.argv[2]
recs = {json.loads(l)['wayback_timestamp']: json.loads(l) for l in open(d / 'receipts.ndjson') if 'wayback_timestamp' in l}
def rows(p):
    b = p.read_bytes()
    if b[:2] == b'\x1f\x8b': b = gzip.decompress(b)
    yield from csv.DictReader(io.StringIO(b.decode('utf-8-sig')), delimiter=';')
out = {}
for p in sorted((d / 'raw').iterdir()):
    if not (p.suffix in ('.raw', '.gz') or p.name.endswith('.csv.raw')): continue
    ts = next((t for t in recs if t in p.name), None)
    if not ts: continue
    rq = recs[ts]
    for r in rows(p):
        n = (r.get('permitnum') or '').strip()
        if not n: continue
        if kind == 'applications':
            o = out.get(n) or {'permit_number': n, 'snapshots': []}
            o.update({k: r.get(k) for k in ('description','issuedate','applieddate','completeddate','coissueddate','statuscurrent','statuscurrentmapped','originaladdress1','originaladdress2','originalcity','originalzip','permitclass','permitclassmapped','workclass','workclassmapped','permittype','permittypemapped','permittypedesc','statusdate','totalsqft','projectcost','housingunits','pin','latitude','longitude','contractorcompanyname','contractortrade','contractorphone')})
            o['source_request'] = {'url': rq['url'], 'original_url': rq['original'], 'wayback_timestamp': ts, 'sha256': rq['sha256']}
            o['snapshots'].append(ts) if ts not in o['snapshots'] else None
            out[n] = o
        else:
            o = out.get(n) or {'permit_number': n, 'inspections': {}, 'snapshots': []}
            o.update({k: r.get(k) for k in ('permittype','applicationtype','applicationdescription','originaladdress1','originalcity','originalstate','latitude','longitude') if r.get(k)})
            key = (r.get('insptype'), r.get('inspseqnumber'), r.get('inspecteddate'), r.get('result'))
            o['inspections']['|'.join(x or '' for x in key)] = {'type': r.get('insptype'), 'description': r.get('description'), 'trade': r.get('inspectiontrade'), 'result': r.get('result'), 'result_mapped': r.get('resultmapped'), 'date': r.get('inspecteddate'), 'final': r.get('final')}
            o['source_request'] = {'url': rq['url'], 'original_url': rq['original'], 'wayback_timestamp': ts, 'sha256': rq['sha256']}
            o['snapshots'].append(ts) if ts not in o['snapshots'] else None
            out[n] = o
with open(d / 'records.ndjson', 'w') as f:
    for o in out.values():
        if kind == 'inspections':
            ins = list(o['inspections'].values()); o['inspections'] = ins
            ds = sorted(x['date'] for x in ins if x['date'])
            o['first_inspection_date'] = ds[0] if ds else None; o['last_inspection_date'] = ds[-1] if ds else None
            fin = sorted(x['date'] for x in ins if x['final'] == 'Yes' and x['result_mapped'] == 'Passed' and x['date'])
            o['final_passed_date'] = fin[-1] if fin else None
        f.write(json.dumps(o) + '\n')
print(len(out), 'permits')
