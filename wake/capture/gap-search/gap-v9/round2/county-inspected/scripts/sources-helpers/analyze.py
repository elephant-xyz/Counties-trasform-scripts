import json, glob, csv, collections, datetime, sys, os
csv.field_size_limit(10**9)
R = os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/round2/county-inspected/sources/'
T = list(csv.DictReader(open(os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/county-inspected-no-permit.csv')))
tpin = {r['pin']: r['town'] for r in T}; treid = {r['reid'].lstrip('0'): r['town'] for r in T}
city = {}; reid2pin = {}
for r in csv.DictReader(open(os.environ['WAKE_WORK_DIR'] + '/track-b/src/hub-parcels/parcels.csv')):
    city[r['PIN_NUM']] = r['CITY_DECODE'] or 'UNINCORPORATED'; reid2pin[r['REID'].lstrip('0')] = r['PIN_NUM']
FOUR = {'UNINCORPORATED', 'WENDELL', 'KNIGHTDALE', 'ROLESVILLE', 'ZEBULON'}
def yr(ms):
    try: return (datetime.datetime(1970,1,1) + datetime.timedelta(milliseconds=ms)).year
    except Exception: return None
out = {}
def layer(name, pinf, permf, datef):
    feats = []
    for f in sorted(glob.glob(R + name + '/raw/page_*.json')):
        feats += json.load(open(f))['features']
    seen=set(); rows=[]
    for ft in feats:
        a = ft['attributes']; k = json.dumps(a, sort_keys=True)
        if k in seen: continue
        seen.add(k); rows.append(ft)
    nd = os.path.join(R, name, 'features.ndjson')
    with open(nd, 'w') as o:
        for ft in rows: o.write(json.dumps(ft) + '\n')
    towns = collections.Counter(); years = collections.Counter(); hitrows = collections.Counter(); hitpins = collections.defaultdict(set)
    haspin = hasperm = haspt = four = 0; dates = []
    for ft in rows:
        a = ft['attributes']; p = str(a.get(pinf) or '').strip()
        if p: haspin += 1
        if a.get(permf) not in (None, '', ' '): hasperm += 1
        g = ft.get('geometry') or {}
        if 'x' in g or 'rings' in g: haspt += 1
        t = city.get(p, '(pin not in parcels)' if p else '(no pin)'); towns[t] += 1
        if t in FOUR: four += 1
        d = a.get(datef) if datef else None
        y = yr(d) if isinstance(d, (int, float)) else None
        if y: dates.append(y)
        years[(y // 10 * 10) if y else None] += 1
        if p in tpin: hitrows[tpin[p]] += 1; hitpins[tpin[p]].add(p)
    out[name] = dict(rows=len(rows), raw_features=len(feats), has_pin=haspin, has_permit_no=hasperm, has_geom=haspt, in_4towns_or_uninc=four,
                     date_range=(min(dates), max(dates)) if dates else None, towns=towns.most_common(), decades=sorted(years.items(), key=lambda x: (x[0] is None, x[0] or 0)),
                     target_rows=dict(hitrows), target_pins={k: len(v) for k, v in hitpins.items()})
layer('wake-wellseptic-septic', 'PIN_NUM', 'PERMIT_NUMBER', 'OPERATION_DATE')
layer('wake-wellseptic-wells', 'PIN_NUM', 'PERMITNUM', None)
layer('wake-agwells', 'PIN_NUM', 'PERMITNUM', 'DRILL_DATE')
layer('wake-openspacewells', 'PIN_NUM', 'PERMITNUM', 'DRILL_DATE')
layer('zebulon-shepards-park-permit', 'PIN_NUM', 'CaseNumber', 'IssuedDate')
layer('zebulon-sidney-creek-permits', 'PIN_NUM', 'CaseNumber', 'IssuedDate')
# tax permit reports
for n in ['November_2019', 'June_2020', 'October_2023']:
    rr = list(csv.reader(open(R + 'wake-tax-permit-report-wayback/parsed/%s/Raw_Data.csv' % n)))
    h = rr[1]; D = [dict(zip(h, x)) for x in rr[2:] if len(x) > 12]
    def d(x):
        try: return datetime.date(1899,12,30) + datetime.timedelta(days=int(float(x)))
        except: return None
    ds = [d(x['PERMIT_ISSUE_DATE']) for x in D]; ds = [x for x in ds if x]
    hit = collections.Counter(); hp = collections.defaultdict(set); towns = collections.Counter()
    for x in D:
        rid = x['PARCEL_NUM'].lstrip('0'); p = reid2pin.get(rid)
        towns[x['CORP_LIMIT'] or 'UNINC(blank)'] += 1
        t = treid.get(rid) or (tpin.get(p) if p else None)
        if t: hit[t] += 1; hp[t].add(rid)
    out['taxreport-' + n] = dict(rows=len(D), date_range=(str(min(ds)), str(max(ds))), towns=towns.most_common(),
        years=sorted(collections.Counter(x.year for x in ds).items()), target_rows=dict(hit), target_reids={k: len(v) for k, v in hp.items()})
json.dump(out, open(R + 'analysis-summary.json', 'w'), indent=1, default=str)
for k, v in out.items(): print(k, json.dumps(v, default=str)[:1500]); print()
