#!/usr/bin/env python3
"""Coverage of the date-fill pass: how many target properties now have at least one dated permit (stdlib only).

Usage: python3 -I coverage.py [--results DIR]     (default $WAKE_WORK_DIR/results/dates-fill)
Reads targets.csv (next to this script) and DIR/dates.csv; writes DIR/coverage.csv and prints it.
"""
import csv, os, re, sys, collections as C
here = os.path.dirname(os.path.abspath(__file__))
a = sys.argv[1:]
res = os.path.expanduser(a[a.index('--results') + 1] if '--results' in a else os.environ['WAKE_WORK_DIR'] + '/results/dates-fill')
iso = re.compile(r'^\d{4}-\d{2}-\d{2}$')
DATES = ('application_date', 'issue_date', 'completion_date', 'final_inspection_date', 'close_date')
dated, numhit, srcs = set(), set(), C.defaultdict(set)
p = os.path.join(res, 'dates.csv')
if os.path.exists(p):
    for r in csv.DictReader(open(p, newline='', encoding='utf-8')):
        if any(iso.match((r.get(k) or '').strip()) for k in DATES):
            dated.add(r['property_cid']); srcs[r['property_cid']].add(r.get('source_key', ''))
            if r.get('matched_undated_permit_number', '').strip(): numhit.add(r['property_cid'])
tot, got, num = C.Counter(), C.Counter(), C.Counter()
for t in csv.DictReader(open(os.path.join(here, 'targets.csv'), newline='', encoding='utf-8')):
    k = (t['town'], t['priority'], t['date_class']); tot[k] += 1
    if t['property_cid'] in dated: got[k] += 1
    if t['property_cid'] in numhit: num[k] += 1
rows = [dict(town=k[0], priority=k[1], date_class=k[2], targets=v, now_dated=got[k], dated_by_same_permit_number=num[k],
             pct=round(100 * got[k] / v, 1)) for k, v in sorted(tot.items(), key=lambda x: (x[0][1], -x[1]))]
T = sum(tot.values()); G = sum(got.values())
rows.append(dict(town='ALL', priority='', date_class='', targets=T, now_dated=G, dated_by_same_permit_number=sum(num.values()), pct=round(100 * G / T, 1)))
os.makedirs(res, exist_ok=True)
with open(os.path.join(res, 'coverage.csv'), 'w', newline='') as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0])); w.writeheader(); w.writerows(rows)
for r in rows: print(','.join(str(v) for v in r.values()))
