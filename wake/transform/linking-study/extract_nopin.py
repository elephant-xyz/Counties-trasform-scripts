# Build track-d/work/nopin.csv (and haspin_wake.csv for calibration) from Track B raw sources (read-only).
import sys, json, gzip, csv, re, os, subprocess
TB = (os.environ['WAKE_WORK_DIR'] + '/track-b/src'); TD = (os.environ['WAKE_WORK_DIR'] + '/track-d')
def s(v):
    if v is None: return None
    v = re.sub(r'\s+', ' ', str(v)).strip(); return v or None
out = csv.writer(open(f'{TD}/work/nopin.csv', 'w', newline='')); out.writerow(['source','permit','oid','addr','city','zip','x','y'])
cal = csv.writer(open(f'{TD}/work/haspin.csv', 'w', newline='')); cal.writerow(['source','permit','oid','pin','addr','city','zip','x','y'])
# 1 Wake County
for l in gzip.open(f'{TB}/wake-county/rows.ndjson.gz', 'rt'):
    a = json.loads(l)['attributes']
    if not s(a.get('PERMIT_NUMBER')): continue
    row = [s(a.get('MAILING_ADDRESS')), s(a.get('MAILING_CITY')), s(a.get('MAILING_POSTAL_CODE')), a.get('X'), a.get('Y')]
    if not s(a.get('PIN')): out.writerow(['wake_county', s(a['PERMIT_NUMBER']), a['OBJECTID']] + row)
    else: cal.writerow(['wake_county', s(a['PERMIT_NUMBER']), a['OBJECTID'], s(a['PIN'])] + row)
# 2 Raleigh trade
for l in gzip.open(f'{TB}/raleigh-trade/rows.ndjson.gz', 'rt'):
    a = json.loads(l)['attributes']
    cl = s(a.get('countylocation'))
    if cl and not re.match(r'^(WAKE|WAK|WC)$', cl, re.I): continue
    if not s(a.get('permitnum')): continue
    row = [s(a.get('originaladdress1')) or s(a.get('originaladdressfull')), s(a.get('originalcity')), s(a.get('originalzip')), None, None]
    pid = f"{s(a['permitnum'])}|{s(a.get('permittype'))}"
    if not s(a.get('pin')): out.writerow(['raleigh_trade', pid, a['OBJECTID']] + row)
    else: cal.writerow(['raleigh_trade', pid, a['OBJECTID'], s(a['pin'])] + row)
# 3 Holly Springs monthly (permit-level, as Track B)
by = {}
for l in open(f'{TB}/holly-springs/rows.ndjson'):
    d = json.loads(l); n = s(d['row'].get('Permit Number'))
    if n: by.setdefault(n, []).append(d)
def split_hs(loc):
    m = re.match(r'^(.*?),\s*([A-Z .\-]+),\s*NC\s*(\d{5})?', loc or '', re.I)
    return (m.group(1), m.group(2), m.group(3)) if m else (loc, None, None)
for n, rows in by.items():
    locs = [s(r['row'].get('Location')) for r in rows]
    pins = {x for x in locs if x and re.fullmatch(r'\d{10}', x)}
    if pins: continue
    addr = next((x for x in locs if x), None); a, c, z = split_hs(addr)
    out.writerow(['holly_springs', n, None, a, c, z, None, None])
# 4 Holly Springs solar workbooks
seen = set()
for fid in ('49427', '52228', '54449'):
    p = subprocess.run([sys.executable, '-I', f'{TD}/scripts/xlsx_all.py', f'{TD}/src-copy/hs-solar/doc-{fid}.bin'], capture_output=True, text=True).stdout
    hdr = {}
    for l in p.splitlines():
        d = json.loads(l); v = {int(k): x for k, x in d['v'].items()}
        if 'Permit Number' in v.values(): hdr[d['sheet']] = {x: k for k, x in v.items()}; continue
        h = hdr.get(d['sheet'])
        if not h: continue
        n = s(v.get(h['Permit Number']))
        if not n or n in seen or not re.match(r'^[A-Z]{2,}\d', n): continue
        seen.add(n); a, c, z = split_hs(s(v.get(h['Location'])))
        out.writerow(['hs_solar', n, None, a, c, z, None, None])
