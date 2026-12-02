#!/usr/bin/env python3
"""v12 re-read (copy of v11-recheck.py): 25 random v12-new permits/units per new source, checked against the saved raw pages; plus
the Raleigh trade relinks (approved strict D9: the agent's recorded address and smallest-polygon PIN both equal the linked PIN) and
the Cary D31 / Morrisville strict rows (present in the saved archive/export records). Unit check: each new unit's records are
identical records on its complex or src_pins parcel, and the permit number is one the v12 unit file says names this unit.
Original: v10 re-read: 25 random WRITTEN v10-new permits per new source (from the built v10 tables), each checked against the SAVED
RAW pages it came from:
  raleigh_portal: saved API JSON pages -> CaseNumber present; MainParcel = linked PIN or the address matches it; dates agree.
  eSuite (Holly Springs, Apex, Fuquay-Varina, Wake Forest): saved search-result HTML pages -> the permit number's row is
    present and its address matches the linked parcel's county address.
  durham: saved ArcGIS JSON pages -> the record is present (permit or CO number).
Writes work/full-v10/recheck-v11.json.
"""
import csv, glob, gzip, html, json, random, re, subprocess
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; W = TB / 'work/full-v12'; TD = TB.parent / 'track-d'; G = TB.parent / 'track-e/gap-v9'
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
random.seed(20261201)
man = {}
units = {}
for l in open(W / 'manifest.ndjson'):
    m = json.loads(l); man[m['property_cid']] = m['pin']
    if m.get('unit'): units[m['property_cid']] = m
import csv as _c
with open(W / 'manifest-pins.csv', 'w', newline='') as _f:
    _w = _c.writer(_f); _w.writerow(['property_cid', 'pin'])
    for _k, _v in man.items(): _w.writerow([_k, _v])
ua = {}
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f): ua.setdefault(c['pin'], []).append(c['ua'])
v9 = set(subprocess.run(['duckdb', '-noheader', '-list', '-c', f"select distinct request_identifier from read_parquet('{TB}/work/full-v11/tables/property_improvement/*.parquet')"], capture_output=True, text=True).stdout.split('\n'))


def q(sql): return list(csv.reader(subprocess.run(['duckdb', '-csv', '-noheader', '-c', sql], capture_output=True, text=True, check=True).stdout.splitlines()))
def nz(v): return None if v in ('', 'NULL', None) else v


SFX = {'CRSG': 'XING', 'LA': 'LN', 'LD': 'LNDG', 'PWY': 'PKWY'}  # D38 street-suffix spellings
def d38(x): return re.sub(r'\b(CRSG|LA|LD|PWY)\b', lambda m: SFX[m.group(1)], (x or '').upper())


def street_ok(pin, address):
    a = ' '.join((address or '').upper().split()); a = re.sub(r',?\s*NC\s+\d{5}(-?\d{4})?$', '', a); a = re.sub(r'\s+\d{5}(\d{4})?$', '', a).rstrip(', ')
    a = re.sub(r',?\s*(HOLLY SPRINGS|FUQUAY[ -]VARINA|WAKE FOREST|APEX|RALEIGH|CARY|GARNER|DURHAM|NEW HILL|WILLOW SPRINGS?)$', '', a).rstrip(', ')
    k = addr_key(d38(a))[1]
    def norm(x): return ' '.join([x.split()[0].lstrip('0')] + x.split()[1:]) if x else x
    return bool(k) and any(norm(addr_key(d38(u))[1]) == norm(k) for u in ua.get(pin, []))


def sample(like):
    rows = q(f"select request_identifier, permit_number, application_received_date, permit_issue_date, property_cid from read_parquet('{W}/tables/property_improvement/*.parquet') where source_http_request like '%{like}%'")
    rows = [r for r in rows if r[0] not in v9]
    return random.sample(rows, min(25, len(rows))), len(rows)


res, pop = {}, {}
# Raleigh portal
smp, pop['raleigh_portal'] = sample('raleighnc-energovpub'); want = {r[1] for r in smp}; found = {}
for f in sorted(glob.glob(str(TB / 'energov-raleigh/full-run/client/pages/*.json.gz'))):
    try: d = json.loads(gzip.decompress(Path(f).read_bytes()))
    except Exception: continue
    for e in ((d.get('Result') or {}).get('EntityResults') or []):
        n = (e.get('CaseNumber') or '').strip()
        if n in want and n not in found: found[n] = e
    if len(found) == len(want): break
out = []
for rid, n, ap, iss, pc in smp:
    e = found.get(n); pin = man[pc]; chk = {'in_saved_response': e is not None}
    if e:
        chk['parcel'] = (e.get('MainParcel') or '').strip() == pin or street_ok(pin, e.get('AddressDisplay'))
        chk['applied'] = nz(ap) == ((e.get('ApplyDate') or '')[:10] if (e.get('ApplyDate') or '')[:4] > '1900' else None)
        chk['issued'] = nz(iss) == ((e.get('IssueDate') or '')[:10] if (e.get('IssueDate') or '')[:4] > '1900' else None)
    out.append({'number': n, 'pin': pin, 'checks': chk})
res['raleigh_portal'] = out

# eSuite towns
PAGES = {'hollyspringsnc.us': [G / 'holly-springs/esuite/harvest/pages'], 'apexnc': [G / 'apex/harvest-esuite-address/pages', TB / 'apex/harvest/pages'],
         'fuquay-varina': [G / 'fuquay-varina/legacy-harvest/pages', TB / 'fuquay/harvest/pages'], 'wakeforestnc': [TB / 'wakeforest/harvest/pages']}
def page_rows(dirs, want):
    hits = {}
    for d in dirs:
        for f in sorted(glob.glob(str(d / '*.html.gz'))):
            s = gzip.decompress(Path(f).read_bytes()).decode('utf-8', 'replace')
            for n in [w for w in want if w in s]:
                for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', s, re.S):
                    if re.search(r'>\s*' + re.escape(n) + r'\s*<', tr):
                        tds = [' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', x)).split()) for x in re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)]
                        hits.setdefault(n, []).append(tds)
    return hits
for host, dirs in PAGES.items():
    smp, pop[host] = sample(host); want = {r[1] for r in smp}; hits = page_rows(dirs, want); out = []
    for rid, n, ap, iss, pc in smp:
        pin = man[pc]; rows = hits.get(n, [])
        chk = {'in_saved_page': bool(rows), 'linked_parcel_address': any(any(street_ok(pin, c) for c in tds) for tds in rows)}
        out.append({'number': n, 'id': rid, 'pin': pin, 'checks': chk})
    res['esuite_' + host] = out

# Durham
smp, pop['durham'] = sample('G5vR3cOjh6g2Ed8E'); out = []
raw = [gzip.decompress(Path(f).read_bytes()).decode('utf-8', 'replace') if f.endswith('.gz') else Path(f).read_text(errors='replace')
       for f in glob.glob(str(G / 'angier-durham/raw/**/*.json*'), recursive=True)]
for rid, n, ap, iss, pc in smp:
    out.append({'number': n, 'pin': man[pc], 'checks': {'in_saved_page': any(re.search(r'[":]\s*"?' + re.escape(n) + r'"?[,}]', r) for r in raw)}})
res['durham'] = out
# Unit links (D34): each sampled unit's permits are byte-identical records also on its complex parcel, and the permit number is one the round-2 file says names this unit
ul = {json.loads(l)['unit_cid']: json.loads(l) for l in open(TB / 'v12/unit-links.ndjson')}
v11units = {json.loads(l)['property_cid'] for l in open(TB / 'work/full-v11/manifest.ndjson') if json.loads(l).get('unit')}
units = {k: v for k, v in units.items() if k not in v11units}
main = {}
for l in open(W / 'manifest.ndjson'):
    m = json.loads(l)
    if not m.get('unit'): main[m['pin']] = m['property_cid']
smpu = random.sample(sorted(units), min(25, len(units))); out = []
for uc in smpu:
    pin = units[uc]['pin']; mcs = [main.get(p) for p in [pin] + ul[uc].get('src_pins', []) if main.get(p)]
    REL = f"{W}/tables/property_has_property_improvement/*.parquet"; ENT = f"{W}/tables/property_improvement/*.parquet"
    ur = q(f"select e.permit_number, r.to_cid from read_parquet('{REL}') r join read_parquet('{ENT}') e on e.cid = r.to_cid where r.property_cid = '{uc}'")
    cr = set(x[0] for x in q(f"select to_cid from read_parquet('{REL}') where property_cid in ({','.join(repr(m) for m in mcs)})")) if mcs else set()
    ur = [(r[0], r[1], r[1]) for r in ur]; cr = {(n, c, c) for n, c, _ in ur if c in cr}
    chk = {'unit_has_permits': bool(ur), 'same_records_on_complex': all(r in cr for r in ur), 'numbers_name_this_unit': all(r[0] in ul[uc]['numbers'] for r in ur)}
    out.append({'unit': uc, 'reid': units[uc]['reid'], 'pin': pin, 'permits': len(ur), 'checks': chk})
res['unit_links'] = out; pop['unit_links'] = len(units)
# Raleigh trade relinks (v12/relink.json) and approved archive rows
rlk = json.load(open(TB / 'v12/relink.json')).get('raleigh_trade', {})
ev = {}
for l in open(TB.parent / 'track-e/gap-v11/raleigh/candidates.ndjson'):
    r = json.loads(l); ev.setdefault(r['request_identifier'], r)
ids = sorted(set(rlk) & set(x[0] for x in q(f"select request_identifier from read_parquet('{W}/tables/property_improvement/*.parquet') where source_http_request like '%Permits_Other_Than_Buildings%'")))
out = []
for rid in random.sample(ids, min(25, len(ids))):
    r = ev.get(rid) or {}; e = r.get('evidence') or {}; pin = rlk[rid]['pin']
    linked = q(f"select x.pin from read_parquet('{W}/tables/property_has_property_improvement/*.parquet') rr join read_parquet('{W}/tables/property_improvement/*.parquet') i on i.cid = rr.to_cid join (select property_cid, pin from read_csv('{W}/manifest-pins.csv', all_varchar=true)) x on x.property_cid = rr.property_cid where i.request_identifier = '{rid}'")
    out.append({'number': rid, 'pin': pin, 'checks': {'written_on_linked_pin': any(x[0] == pin for x in linked), 'address_pin_agrees': e.get('address_pin') == pin or r.get('gap_pin') == pin, 'polygon_pin_agrees': e.get('polygon_pin') == pin or r.get('gap_pin') == pin}})
res['raleigh_trade_relink'] = out; pop['raleigh_trade_relink'] = len(ids)
app = [json.loads(l) for l in open(TB.parent / 'track-e/v12/candidates-approved-archive.ndjson')]
recs = set()
for f in ('cary-permit-applications-wayback/records.ndjson', 'cary-permit-inspections-wayback/records.ndjson', 'morrisville-tom-permit-data-wayback/records.ndjson'):
    for l in open(TB.parent / 'track-e' / f): recs.add(json.loads(l)['permit_number'].strip())
for f in glob.glob(str(TB.parent / 'track-e/*/manual/*.csv')):
    for r in csv.DictReader(open(f, encoding='utf-8-sig')):
        r = {k.strip().lstrip('\ufeff').lower().replace(' ', '_'): v for k, v in r.items()}
        for k in ('permitnum', 'permit_number', 'permitnumber'):
            if r.get(k): recs.add(r[k].strip())
written = set(x[0] for x in q(f"select permit_number from read_parquet('{W}/tables/property_improvement/*.parquet')"))
out = [{'number': a['number'], 'pin': a['pin'], 'checks': {'in_saved_records': a['number'] in recs, 'written': a['number'] in written}} for a in random.sample(app, min(25, len(app)))]
res['approved_archive'] = out; pop['approved_archive'] = len(app)
# D37 archived Wake Tax workbooks: the sampled row is in the saved parsed workbook (same permit number + account) and its address matches the linked PIN
TX = TB.parent / 'track-e/gap-v9/round2/county-inspected/sources/wake-tax-permit-report-wayback/parsed'
wb = {}
for m in ('November_2019', 'June_2020', 'October_2023'):
    data = list(csv.reader(open(TX / m / 'Raw_Data.csv', encoding='utf-8-sig'))); hi = next(i for i, r in enumerate(data) if 'PERMIT_TYPE' in r); h = data[hi]
    for r in data[hi + 1:]:
        if len(r) >= len(h): wb[(r[h.index('PERMIT_NUMBER')].strip(), r[h.index('PARCEL_NUM')].strip().zfill(7))] = r[h.index('LOCATION_ADDRESS')]
tx = [json.loads(l) for l in open(TB / 'v12/candidates-wake_tax_report.ndjson')]
written_ids = set(x[0] for x in q(f"select request_identifier from read_parquet('{W}/tables/property_improvement/*.parquet') where source_http_request like '%Permit%Data%' or source_http_request like '%Permit%20Report%'"))
out = []
for a in random.sample(tx, min(25, len(tx))):
    n, reid = a['id'].split('|'); addr = wb.get((n, reid))
    out.append({'number': a['id'], 'pin': a['pin'], 'checks': {'in_saved_workbook': addr is not None, 'address_matches_linked_pin': street_ok(a['pin'], addr), 'written': a['id'] in written_ids}})
res['wake_tax_report_D37'] = out; pop['wake_tax_report_D37'] = len(tx)
# D39 Cary archived monthly reports: the sampled permit is a parsed row of its saved PDF (same number) and the row's address matches the linked PIN
crp = {}
for l in open(TB.parent / 'track-e/gap-v11/cary/work/report-permits.ndjson'):
    r = json.loads(l); crp.setdefault(r['permit'], r)
cr = [json.loads(l) for l in open(TB / 'v12/candidates-cary_reports.ndjson')]
wr = set(x[0] for x in q(f"select permit_number from read_parquet('{W}/tables/property_improvement/*.parquet') where source_http_request like '%www.townofcary.org/Assets/Inspections%'"))
out = []
for a in random.sample(cr, min(25, len(cr))):
    r = crp.get(a['number']); f = TB.parent / 'track-e/gap-v11/cary/raw/reports' / r['file'] if r else None
    out.append({'number': a['number'], 'pin': a['pin'], 'checks': {'in_parsed_report': r is not None, 'saved_pdf_exists': bool(f and f.exists()), 'address_matches_linked_pin': bool(r) and street_ok(a['pin'], r['addr']), 'written': a['number'] in wr}})
res['cary_reports_D39'] = out; pop['cary_reports_D39'] = len(cr)
summ = {k: {'population': pop.get(k.replace('esuite_', '')) if k.startswith('esuite_') else pop.get(k), 'sampled': len(v), 'all_checks_pass': sum(all(x['checks'].values()) for x in v),
            'failed': [(x.get('number') or x.get('reid'), [c for c, ok in x['checks'].items() if not ok]) for x in v if not all(x['checks'].values())]} for k, v in res.items()}
json.dump({'summary': summ, 'results': res}, open(W / 'recheck-v12.json', 'w'), indent=1); print(json.dumps(summ, indent=1))
