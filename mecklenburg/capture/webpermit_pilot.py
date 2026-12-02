# Pilot of the legacy issuer portal, parcel-driven: parcel search -> address pages -> project pages (permits with issue
# date and status, parcel number as printed). Measures requests per parcel and compares with the published group.
import sys, re, json, gzip, time, os, html, statistics
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import webpermit as wp
W = os.environ['MECKLENBURG_WORK_DIR']; OUT = os.path.join(W, 'probe', 'webpermit', 'pilot'); os.makedirs(OUT, exist_ok=True)
pub = {}
for l in gzip.open(os.path.join(W, 'base', 'pi-index.ndjson.gz'), 'rt'):
    if l.strip(): r = json.loads(l); pub[r['parcel']] = set(r['permits'])
parcels = sys.argv[1:] or (lambda ids: [ids[i * len(ids) // 25 + 311] for i in range(25)])(sorted(pub))
def cells(row): return [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', c))).strip() for c in re.findall(r'<td[^>]*>(.*?)</td>', row, flags=re.S)]
c = wp.Client(); res = []; lat = []
def timed(fn, *a, **k):
    t = time.time(); r = fn(*a, **k); lat.append(time.time() - t); time.sleep(1.0); return r
for parcel in parcels:
    n0 = c.requests; st, p = timed(c.search, 'SearchByAddress', ParcelNumber=parcel)
    addrs = [b for a, b in wp.links(p) if a == 'Address']; permits = {}; projects = set()
    for a in addrs:
        st, ap = timed(c.get, f'Default.aspx?PossePresentation=Address&PosseObjectId={a}'); open(os.path.join(OUT, f'{parcel}-address-{a}.html'), 'w').write(ap)
        for kind, pid in wp.links(ap):
            if kind != 'Project' or pid in projects: continue
            projects.add(pid); st, pp = timed(c.get, f'Default.aspx?PossePresentation=Project&PosseObjectId={pid}'); open(os.path.join(OUT, f'{parcel}-project-{pid}.html'), 'w').write(pp)
            x = wp.text(pp); pm = re.search(r'Parcel # (\S+)', x); ad = re.search(r'Address (.*?) Parcel #', x)
            for row in re.findall(r'<tr[^>]*>(.*?)</tr>', pp, flags=re.S):
                cs = cells(row); num = next((v for v in cs if re.fullmatch(r'[A-Z]{1,2}\d{6,8}', v)), None)
                if num and 'Permit' in row and 'PosseObjectId' in row:
                    i = cs.index(num); permits[num] = {'issue': cs[i + 1] if i + 1 < len(cs) else None, 'status': cs[i + 2] if i + 2 < len(cs) else None, 'parcel_printed': pm.group(1) if pm else None, 'address': ad.group(1) if ad else None}
    known = pub.get(parcel, set()); found = set(permits)
    res.append({'parcel': parcel, 'requests': c.requests - n0, 'addresses': len(addrs), 'projects': len(projects), 'permits_found': len(found), 'published_legacy_permits': len([k for k in known if re.fullmatch(r'B\d+', k)]), 'published_also_found': len(found & known), 'published_not_found': sorted(k for k in known - found if re.fullmatch(r'B\d+', k))[:5], 'new_by_letter': {L: sum(1 for k in found - known if k[0] == L) for L in sorted(set(k[0] for k in found - known))}, 'parcel_printed_other': sorted(set(v['parcel_printed'] for v in permits.values() if v['parcel_printed'] != parcel))[:3], 'statuses': sorted(set(str(v['status']) for v in permits.values()))[:6]})
    print(json.dumps(res[-1]), flush=True)
tot = lambda k: sum(r[k] for r in res)
summary = {'parcels': len(res), 'requests': c.requests, 'requests_per_parcel': round(c.requests / len(res), 1), 'latency_p50': round(statistics.median(lat), 2), 'latency_p95': round(sorted(lat)[int(len(lat) * .95) - 1], 2), 'permits_found': tot('permits_found'), 'published_legacy_permits': tot('published_legacy_permits'), 'published_also_found': tot('published_also_found'), 'new_permits': tot('permits_found') - tot('published_also_found')}
json.dump({'summary': summary, 'parcels': res}, open(os.path.join(OUT, 'pilot.json'), 'w'), indent=1); print('SUMMARY', json.dumps(summary))
