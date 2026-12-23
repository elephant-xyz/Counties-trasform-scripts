#!/usr/bin/env python3
"""Count new HCAD accounts from v4 ArcGIS sources: hgac-ossf (H-GAC OSSF permits, Harris rows; point-in-parcel,
house number checked against HCAD str_num) and houston-pd-sidewalk-2020-2023 (address join, else point-in-parcel)."""
import sys, os, json, gzip, collections
sys.path.insert(0, os.path.dirname(__file__)); from houston_addr import Index
V4 = os.path.join(os.environ['HARRIS_REPAIR_DIR'], 'repair', 'harris-tx-permits-v4'); WORK = f'{V4}/work-houston'
idx = Index(f'{WORK}/roll.tsv')
strnum = {}
for l in open(f'{WORK}/roll.tsv', encoding='utf-8'):
    a = l.split('\t'); strnum[a[0]] = a[4].lstrip('0')
sp = {}
for l in gzip.open(f'{WORK}/spatial-houston-sources.ndjson.gz', 'rt'):
    r = json.loads(l); sp[(r['src'], r['oid'])] = (r['acct'], r['reason'])
res = {}
for src in ['hgac-ossf', 'houston-pd-sidewalk-2020-2023']:
    t = collections.Counter(); new = set(); joined = set(); city = collections.Counter(); yrs = collections.Counter()
    for l in gzip.open(f'{V4}/source/{src}/rows.ndjson.gz', 'rt'):
        a = json.loads(l)['attributes']; t['rows'] += 1; acct = None
        if src == 'houston-pd-sidewalk-2020-2023':
            acct, m = idx.join(a.get('USER_Project_Address'))
            if not acct:
                s = sp.get((src, a['OBJECTID']));
                if s and s[0]: acct, m = s[0], 'point_in_parcel'
                else: m = m + '+' + (s[1] if s else 'no_point')
        else:
            s = sp.get((src, a['OBJECTID'])); m = s[1] if s else 'no_point'
            if s and s[0]:
                sn = (a.get('Street_Number') or '').strip().lstrip('0')
                if sn and sn == strnum.get(s[0]): acct, m = s[0], 'point_in_parcel+house_number_agrees'
                elif sn: acct, m = None, 'point_in_parcel_house_number_differs'
                else: acct, m = s[0], 'point_in_parcel_no_house_number'
            yrs[(a.get('Permit_Year') or '?')[:3]] += 1
        t[m] += 1
        if acct and acct in idx.info:
            joined.add(acct)
            if not idx.info[acct][0]: new.add(acct)
    for x in new: city[idx.info[x][1]] += 1
    res[src] = {'counts': dict(t), 'joined_accounts': len(joined), 'new_accounts': len(new), 'new_points_of_1583000': round(100 * len(new) / 1583000, 2), 'new_by_postal_city': dict(city.most_common(12))}
    open(f'{WORK}/{src}-new-accounts.txt', 'w').write('\n'.join(sorted(new)) + '\n')
json.dump(res, open(f'{WORK}/arcgis-counts.json', 'w'), indent=1); print(json.dumps(res, indent=1))
