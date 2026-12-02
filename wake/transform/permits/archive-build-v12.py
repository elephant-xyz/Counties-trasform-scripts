#!/usr/bin/env python3
"""v12 APPROVED-LINK rows only (copy of archive-build.py): rows the v9 builder could not link but an approved rule did
(Cary D31 strict D9 / c_unit, 2026-11-29; Morrisville round-2 strict D9 "b", applied by D9). Output: track-e/v12/candidates-approved-archive.ndjson.
Original docstring: v9 candidates from the Oracle track-e retrievals (user decision D21, 2026-11-28: archived copies allowed where no
live source exists; the team member's live manual exports win where they overlap).
Sources (read-only):
  track-e/cary-permit-applications-wayback/records.ndjson   (10 Internet Archive snapshots of Cary's export, 2013-2026)
  track-e/cary-permit-inspections-wayback/records.ndjson    (5 snapshots; permits known only from inspections)
  track-e/morrisville-tom-permit-data-wayback/records.ndjson (Mar 2025 snapshot)
  + live manual exports when present: track-e/<source>/manual/*.csv
Rules: dedupe per town against every permit already in the latest built tables (Cary: published Cary + cary_new;
Morrisville: none yet). Cary mapping = the published Cary transform (cary()/caryStatus(), unchanged). Linking: PIN when it
is a current published parcel; otherwise address match AND smallest containing parcel polygon must agree (strict rule).
Citation: GET https://web.archive.org/web/<ts>id_/<host/path without scheme> (lexicon URL pattern), query in
multiValueQueryString; live exports cite the town's dataset export URL.
Usage: archive-build.py [--tables work/full-v8/tables] -> track-e/v9/candidates-{cary_archive,cary_inspections,morrisville}.ndjson + report
"""
import csv, glob, json, re, subprocess, sys, collections as C
from pathlib import Path
from urllib.parse import urlsplit, parse_qsl
TB = Path(__file__).resolve().parent.parent; TE = TB.parent / 'track-e'; TD = TB.parent / 'track-d'; OUT = TE / 'v12'; OUT.mkdir(exist_ok=True)
APPROVED = {}
for l in open(TE / 'gap-v11/cary/candidates.ndjson'):
    r = json.loads(l)
    if 'D31' in str(r.get('decision')): APPROVED[('cary', r['permit_number'])] = (r['pin'], f"D31 approved {r['rule']} (round 2, all points agree)")
for l in open(TE / 'gap-v11/morrisville/candidates.ndjson'):
    r = json.loads(l)
    if r['rule'] == 'b': APPROVED[('mv', r['number'])] = (r['pin'], 'round-2 strict D9: address and point agree (PIN in source retired or missing)')
APP_OUT = []
TABLES = sys.argv[sys.argv.index('--tables') + 1] if '--tables' in sys.argv else str(TB / 'work/full-v8/tables')
_src = (TD / 'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
parcels = set(json.loads(l)['parcel_identifier'] for l in open(TB / 'work/published/county-tables/parcel.ndjson'))
full, loose, cid2pin = C.defaultdict(list), C.defaultdict(list), {}
with open(TD / 'work/county_keys.csv', newline='') as f:
    for c in csv.DictReader(f):
        cid2pin[c['property_cid']] = c['pin']
        if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)


def q(sql): return set(subprocess.run(['duckdb', '-noheader', '-list', '-c', sql], capture_output=True, text=True, check=True).stdout.split('\n')) - {''}
existing_cary = q(f"select distinct permit_number from read_parquet('{TABLES}/property_improvement/*.parquet') where source_http_request like '%townofcary%'")
existing_mv = q(f"select distinct permit_number from read_parquet('{TABLES}/property_improvement/*.parquet') where source_http_request like '%townofmorrisville%'")


def addr_match(street, z):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, 'no_usable_address'
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match'
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property')
    return None, 'ambiguous_multi_pin'


def pip_pins(points):  # [(key, lon, lat)] -> {key: pin} smallest containing published parcel polygon
    if not points: return {}
    with open(OUT / 'points.csv', 'w', newline='') as f:
        w = csv.writer(f); w.writerow(['k', 'x', 'y']); w.writerows(points)
    sql = f"""load spatial; attach '{TD}/work/wake.duckdb' as d (read_only);
create temp table p as select k, ST_Point(x::double, y::double) g from read_csv('{OUT}/points.csv', all_varchar=true);
copy (select k, list(property_cid order by a)[1] property_cid from (select p.k, q.property_cid, ST_Area(q.g) a from p join d.poly q on ST_Contains(q.g, p.g)) group by k) to '{OUT}/pip.csv' (header);"""
    subprocess.run(['duckdb', '-c', sql], check=True, capture_output=True, text=True)
    return {r['k']: cid2pin.get(r['property_cid']) for r in csv.DictReader(open(OUT / 'pip.csv'))}


def wayback_request(ts, original):
    u = urlsplit(original); mv = {}
    for k, v in parse_qsl(u.query, keep_blank_values=True): mv.setdefault(k, []).append(v)
    r = {'method': 'GET', 'url': f'https://web.archive.org/web/{ts}id_/{u.netloc}{u.path}'}
    if mv: r['multiValueQueryString'] = mv
    return r


def live_request(url):
    u = urlsplit(url); mv = {}
    for k, v in parse_qsl(u.query, keep_blank_values=True): mv.setdefault(k, []).append(v)
    r = {'method': 'GET', 'url': f'{u.scheme}://{u.netloc}{u.path}'}
    if mv: r['multiValueQueryString'] = mv
    return r


# --- Cary mapping: published transform, unchanged ---
def family(c): return 'ResidentialConstruction' if re.match(r'(?i)^Residential$', c or '') else 'CommercialConstruction' if re.match(r'(?i)^(Non-Residential|Commercial)$', c or '') else 'GeneralBuilding'
def cary_type(r):
    t = (r.get('permittypemapped') or '').strip(); code = (r.get('permittype') or '').strip(); c = (r.get('permitclassmapped') or '').strip()
    action = 'New' if (r.get('workclassmapped') or '').strip() == 'New' else None
    if code == 'PVRS': return 'Solar', action
    for pat, typ in (('^Mechanical', 'MechanicalHVAC'), ('^Electrical', 'Electrical'), ('^Plumbing', 'Plumbing')):
        if re.match('(?i)' + pat, t): return typ, action
    if re.match('(?i)^Demolition', t): return 'Demolition', 'Remove'
    for pat, typ in (('^Roof', 'Roofing'), ('^Pool', 'PoolSpaInstallation'), ('^Fence', 'Fencing')):
        if re.match('(?i)' + pat, t): return typ, action
    if re.match('(?i)^Building', t): return family(c), action
    return None, None
CS = {'CC': 'Completed', 'CO': 'Completed', 'PI': 'Permitted', 'PW': 'Cancelled', 'RJ': 'Cancelled', 'PR': 'Cancelled', 'PC': 'Planned', 'AP': 'Planned', 'PA': 'Planned', 'HD': 'OnHold'}
def cary_status(s):
    m = re.search(r'\(([A-Z]{2})\)\s*$', (s or '').strip()); return CS.get(m.group(1)) if m else None
def d10(s): s = (s or '').strip()[:10]; return s if re.fullmatch(r'\d{4}-\d{2}-\d{2}', s) and s <= '2026-11-28' else None


rep = {}
# ---------------- Cary permit-applications (archive; live manual export wins) ----------------
CARY_ORIG = {}
for l in open(TE / 'cary-permit-applications-wayback/receipts.ndjson'):
    r = json.loads(l); CARY_ORIG[r.get('wayback_timestamp')] = r.get('original')
live = {}
for f in glob.glob(str(TE / 'cary-permit-applications/manual/*.csv')):
    for r in csv.DictReader(open(f, encoding='utf-8-sig')):
        r = {k.strip().lstrip('\ufeff').lower().replace(' ', ''): v for k, v in r.items()}; n = (r.get('permitnum') or r.get('permitnumber') or '').strip()
        if n: live[n] = r
rows = {}
for l in open(TE / 'cary-permit-applications-wayback/records.ndjson'):
    r = json.loads(l); rows[r['permit_number'].strip()] = r
t = C.Counter(); out = []; need_pip = []
for n, r in rows.items():
    if n in existing_cary: t['already_published'] += 1; continue
    src_live = n in live; rr = live[n] if src_live else r
    if src_live: req = live_request('https://data.townofcary.org/explore/dataset/permit-applications/download?format=csv'); t['from_live_export'] += 1
    else:
        ts = sorted(r['snapshots'])[-1]; req = wayback_request(ts, CARY_ORIG.get(ts) or 'https://data.townofcary.org/explore/dataset/permit-applications/download?format=csv')
    typ, act = cary_type(rr)
    rec = {'number': n, 'type': typ, 'action': act, 'status': cary_status(rr.get('statuscurrent')), 'applied': d10(rr.get('applieddate')), 'issued': d10(rr.get('issuedate')),
           'completed': d10(rr.get('completeddate')), 'request': req, 'source': 'cary_live_export' if src_live else 'cary_archive'}
    pin = (rr.get('pin') or '').strip()
    if re.fullmatch(r'\d{9,10}', pin) and pin.zfill(10) in parcels: rec.update(pin=pin.zfill(10), method='pin_in_source'); out.append(rec); t['linked_by_pin'] += 1; continue
    lat, lon = (rr.get('latitude') or '').strip(), (rr.get('longitude') or '').strip()
    if not (lat and lon):
        if ('cary', n) in APPROVED: p, mth = APPROVED[('cary', n)]; rec.update(pin=p, method=mth); APP_OUT.append(rec); t['approved_link'] += 1
        else: t['no_pin_no_point'] += 1
        continue
    rec['_addr'] = (rr.get('originaladdress1') or '').strip(); rec['_zip'] = (rr.get('originalzip') or '')[:5] or None; rec['_k'] = n; need_pip.append((n, lon, lat)); out.append(rec)
pip = pip_pins(need_pip); kept = []
for rec in out:
    if rec.get('method'): kept.append(rec); continue
    apin, acls = addr_match(rec.pop('_addr'), rec.pop('_zip')); ppin = pip.get(rec.pop('_k'))
    if apin and ppin and apin == ppin and apin in parcels: rec.update(pin=apin, method=f'address+point agree (address {acls}, polygon smallest)'); kept.append(rec); t['linked_by_point_and_address'] += 1
    elif ('cary', rec['number']) in APPROVED: p, mth = APPROVED[('cary', rec['number'])]; rec.update(pin=p, method=mth); APP_OUT.append(rec); t['approved_link'] += 1
    else: t['not_linked'] += 1
rep['cary_permit_applications'] = {'rows': len(rows), 'candidates': len(kept), **t}
cary_written = {x['number'] for x in kept} | existing_cary | {x['number'] for x in APP_OUT}

# ---------------- Cary permit-inspections: permits only known from inspections ----------------
INS_ORIG = {}
for l in open(TE / 'cary-permit-inspections-wayback/receipts.ndjson'):
    r = json.loads(l); INS_ORIG[r.get('wayback_timestamp')] = r.get('original')
def ins_type(txt):
    u = (txt or '').upper()
    if 'DEMOLITION' in u: return 'Demolition', 'Remove'
    if 'MECHANICAL' in u or 'HVAC' in u: return 'MechanicalHVAC', None
    if 'ELECTRIC' in u: return 'Electrical', None
    if 'PLUMB' in u: return 'Plumbing', None
    if 'ROOF' in u: return 'Roofing', None
    if 'POOL' in u: return 'PoolSpaInstallation', None
    if 'FENCE' in u: return 'Fencing', None
    if 'NEW SNGL FAM' in u or 'NEW SINGLE' in u or 'TOWNHOUSE' in u: return 'ResidentialConstruction', 'New'
    if 'RESIDENTIAL' in u: return 'ResidentialConstruction', None
    if 'COMMERCIAL' in u or 'NON-RES' in u: return 'CommercialConstruction', None
    return 'GeneralBuilding', None
live_ins = C.defaultdict(list)
for f in glob.glob(str(TE / 'cary-permit-inspections/manual/*.csv')):
    for r in csv.DictReader(open(f, encoding='utf-8-sig')):
        r = {k.strip().lstrip('\ufeff').lower().replace(' ', ''): v for k, v in r.items()}; n = (r.get('permitnumber') or '').strip()
        if n: live_ins[n].append(r)
def live_ins_rec(n, rs):
    final_ok = any((x.get('final') or '').lower() == 'yes' and (x.get('resultmapped') or '').lower() in ('passed', 'approved') for x in rs)
    dates = sorted(x['inspecteddate'][:10] for x in rs if re.fullmatch(r'\d{4}-\d{2}-\d{2}', (x.get('inspecteddate') or '')[:10]))
    typ, act = ins_type(rs[0].get('permittype') or rs[0].get('applicationtype'))
    return {'number': n, 'type': typ, 'action': act, 'status': 'Completed' if final_ok else None, 'applied': None, 'issued': None,
            'final_inspection': dates[-1] if final_ok and dates else None, 'request': live_request('https://data.townofcary.org/explore/dataset/permit-inspections/download?format=csv'),
            'source': 'cary_inspections_live_export'}, (rs[0].get('originaladdress1') or '').strip()
t = C.Counter(); out = []; need_pip = []; seen_ins = set()
for l in open(TE / 'cary-permit-inspections-wayback/records.ndjson'):
    r = json.loads(l); n = r['permit_number'].strip(); seen_ins.add(n)
    if n in cary_written: t['already_covered'] += 1; continue
    ts = sorted(r['snapshots'])[-1]; req = wayback_request(ts, INS_ORIG.get(ts) or 'https://data.townofcary.org/explore/dataset/permit-inspections/download?format=csv')
    typ, act = ins_type(r.get('permittype') or r.get('applicationtype'))
    ins = r.get('inspections') or []
    final_ok = any((i.get('final') or '').lower() == 'yes' and (i.get('result_mapped') or '').lower() in ('passed', 'approved') for i in ins)
    dates = sorted(i['date'][:10] for i in ins if re.fullmatch(r'\d{4}-\d{2}-\d{2}', (i.get('date') or '')[:10]))
    rec = {'number': n, 'type': typ, 'action': act, 'status': 'Completed' if final_ok else None, 'applied': None, 'issued': None,
           'final_inspection': dates[-1] if final_ok and dates else None, 'request': req, 'source': 'cary_inspections_archive'}
    lat, lon = (r.get('latitude') or '').strip(), (r.get('longitude') or '').strip()
    if not (lat and lon): t['no_point'] += 1; continue
    if n in live_ins:  # live export wins for the record content; the archived point still confirms the link
        lrec, _ = live_ins_rec(n, live_ins[n]); rec.update({k: v for k, v in lrec.items()}); t['from_live_export'] += 1
    rec['_addr'] = (r.get('originaladdress1') or '').strip(); rec['_k'] = n; need_pip.append((n, lon, lat)); out.append(rec)
pip = pip_pins(need_pip); kept = []
for n, rs in live_ins.items():  # permits only in the live export (no point in that export): unique-address rule (Holly Springs / Garner precedent)
    if n in seen_ins or n in cary_written: continue
    rec, addr = live_ins_rec(n, rs); apin, acls = addr_match(addr, None)
    if apin and acls == 'unique' and apin in parcels: rec.update(pin=apin, method='address unique (live export has no point)'); kept.append(rec); t['live_only_linked_by_unique_address'] += 1
    else: t['live_only_not_linked'] += 1
for rec in out:
    apin, acls = addr_match(rec.pop('_addr'), None); ppin = pip.get(rec.pop('_k'))
    if apin and ppin and apin == ppin and apin in parcels: rec.update(pin=apin, method=f'address+point agree (address {acls}, polygon smallest)'); kept.append(rec); t['linked_by_point_and_address'] += 1
    elif ('cary', rec['number']) in APPROVED: p, mth = APPROVED[('cary', rec['number'])]; rec.update(pin=p, method=mth); APP_OUT.append(rec); t['approved_link'] += 1
    else: t['not_linked'] += 1
rep['cary_permit_inspections'] = {'candidates': len(kept), **t}

# ---------------- Morrisville tom_permit_data (archive; live export wins) ----------------
def mv_type(pt, wc):
    u = f'{pt} {wc}'.upper()
    if re.search(r'SIGN|TENT|EVENT|FOOD|ZONING|ESO FIRE|FIRE ALARM MONITOR', u): return None, None
    if 'DEMOLITION' in u: return 'Demolition', 'Remove'
    if 'SOLAR' in u or 'PHOTOVOLTAIC' in u: return 'Solar', None
    if 'MECHANICAL' in u or 'HVAC' in u: return 'MechanicalHVAC', None
    if 'ELECTRIC' in u: return 'Electrical', None
    if 'PLUMB' in u: return 'Plumbing', None
    if 'ROOF' in u: return 'Roofing', None
    if 'POOL' in u: return 'PoolSpaInstallation', None
    if 'FENCE' in u: return 'Fencing', None
    if 'FIRE' in u or 'SPRINKLER' in u: return 'FireProtectionSystem', None
    if 'NEW' in u and ('RESIDENTIAL' in u or 'SINGLE' in u or 'TOWNHOME' in u): return 'ResidentialConstruction', 'New'
    if 'RESIDENTIAL' in u: return 'ResidentialConstruction', None
    if 'COMMERCIAL' in u: return 'CommercialConstruction', None
    return 'GeneralBuilding', None
MS = {'Issued': 'Permitted', 'Finaled': 'Completed', 'Final': 'Completed', 'Completed': 'Completed', 'Closed': 'Completed', 'Void': 'Cancelled', 'Withdrawn': 'Cancelled', 'Cancelled': 'Cancelled', 'In Review': 'Planned', 'Submitted': 'Planned', 'Pending': 'Planned'}
mv_live = {}
for f in glob.glob(str(TE / 'morrisville-tom-permit-data/manual/*.csv')):
    for r in csv.DictReader(open(f, encoding='utf-8-sig')):
        r = {k.strip().lstrip('\ufeff').lower().replace(' ', '_'): v for k, v in r.items()}; r['work_class'] = r.get('permit_workclass'); r['status'] = r.get('permit_status'); r['finalize_date'] = r.get('finalized_date'); n = (r.get('permit_number') or '').strip()
        if n: mv_live[n] = r
t = C.Counter(); kept = []; skipped_types = C.Counter()
mv_rows = {json.loads(l)['permit_number'].strip(): json.loads(l) for l in open(TE / 'morrisville-tom-permit-data-wayback/records.ndjson')}
for n in sorted(set(mv_rows) | set(mv_live)):
    if n in existing_mv: t['already_published'] += 1; continue
    src_live = n in mv_live; r = mv_live[n] if src_live else mv_rows[n]
    typ, act = mv_type(r.get('permit_type'), r.get('work_class'))
    if typ is None: skipped_types[r.get('permit_type')] += 1; t['not_a_property_improvement'] += 1; continue
    if src_live: req = live_request('https://opendata.townofmorrisville.org/explore/dataset/tom_permit_data/download?format=csv')
    else:
        sr = r['source_request']; req = wayback_request(sr['wayback_timestamp'], sr['original_url'])
    pin = (r.get('parcel_number') or '').strip()
    meth = 'pin_in_source'
    if not (re.fullmatch(r'\d{10}', pin) and pin in parcels):
        if ('mv', n) not in APPROVED: t['pin_not_a_current_parcel'] += 1; continue
        pin, meth = APPROVED[('mv', n)]; t['approved_link'] += 1
    (APP_OUT if meth != 'pin_in_source' else kept).append({'number': n, 'pin': pin, 'method': meth, 'type': typ, 'action': act, 'status': MS.get((r.get('status') or '').strip()),
                 'applied': d10(r.get('apply_date')), 'issued': d10(r.get('issue_date')), 'finaled': d10(r.get('finalize_date')), 'request': req,
                 'source': 'morrisville_live_export' if src_live else 'morrisville_archive'})
    t['linked_by_pin'] += 1; t['from_live_export'] += src_live
with open(OUT / 'candidates-approved-archive.ndjson', 'w') as f:
    for x in APP_OUT: f.write(json.dumps({k: v for k, v in x.items() if not k.startswith('_')}) + '\n')
rep['approved_written'] = len(APP_OUT); rep['approved_expected'] = len(APPROVED); rep['approved_missing'] = sorted(f'{a}:{b}' for a, b in APPROVED if b not in {x['number'] for x in APP_OUT})
rep['morrisville'] = {'rows': len(set(mv_rows) | set(mv_live)), 'candidates': len(kept), **t, 'skipped_types': dict(skipped_types.most_common(10))}
json.dump(rep, open(OUT / 'archive-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
