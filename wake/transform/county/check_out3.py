#!/usr/bin/env python3
"""Independent check of every out3 addition against the source rows.
usage: check_out3.py <zip-dir> [ids-file]"""
import csv, gzip, json, os, sys, zipfile, datetime
R = os.path.join(os.path.dirname(__file__), '..', 'source', 'rolls')
W = os.path.join(os.path.dirname(__file__), '..', 'work')
ser = lambda v: (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(v)))).isoformat() if v and v.strip() not in ('', '0') else None
fl = lambda v: float(v) if v not in (None, '') else None
bills = {}
for r in csv.DictReader(gzip.open(f'{R}/taxbill.csv.gz', 'rt')):
    if r['tax_year'] == '2026' and r['year_for'] == '2026':
        bills[f"{r['reid']}:{r['account']}:{r['billing_type']}"] = r
roll = {}; rsales = {}
for yr, tag in ((2023, 'Dec2023'), (2019, 'Nov2019')):
    for r in csv.DictReader(gzip.open(f'{R}/roll_{tag}.csv.gz', 'rt')):
        if r['card'] != '01':
            continue
        roll.setdefault((yr, r['reid']), r)
        for pk, dk in (('total_sale_price', 'total_sale_date'), ('land_sale_price', 'land_sale_date')):
            d = ser(r[dk])
            if d:
                rsales.setdefault((r['reid'], d), []).append((fl(r[pk]), r['deed_book'], r['deed_page'], ser(r['deed_date'])))
owners = {o['reid']: o for o in map(json.loads, open(f'{W}/added-owners.ndjson'))}
gis = {o['reid']: o for o in map(json.loads, open(f'{W}/gis104.ndjson'))}
zd = sys.argv[1]
ids = [l.strip() + '.zip' for l in open(sys.argv[2])] if len(sys.argv) > 2 else sorted(os.listdir(zd))
n = bad = 0
def fail(*a):
    global bad; bad += 1; print('MISMATCH', *a)
for f in ids:
    z = zipfile.ZipFile(f'{zd}/{f}'); names = set(z.namelist()); J = lambda x: json.loads(z.read(x))
    for nm in names:
        if nm.startswith('tax_add'):
            t = J(nm); n += 1
            if t['tax_year'] == 2026:
                b = bills.get(t['request_identifier'])
                ok = b and t['property_building_amount'] == fl(b['building_value']) and t['property_land_amount'] == fl(b['land_value']) \
                    and t['property_assessed_value_amount'] == fl(b['total_real_value']) and t['property_taxable_value_amount'] == fl(b['net_billable_value']) \
                    and abs(t['yearly_tax_amount'] - fl(b['total_billed'])) < 0.005 and (t.get('property_exemption_amount') or 0) == (fl(b['tax_relief_value']) if fl(b['tax_relief_value']) > 0 else 0)
            else:
                r = roll.get((t['tax_year'], t['request_identifier']))
                ok = r and t['property_building_amount'] == fl(r['bldg_value']) and t['property_land_amount'] == fl(r['land_value']) \
                    and t['property_assessed_value_amount'] == fl(r['bldg_value']) + fl(r['land_value'])
            if not ok: fail(f, nm, t)
        elif nm.startswith('sales_history_old'):
            s = J(nm); n += 1; k = nm[len('sales_history_old'):-5]
            c = rsales.get((s['request_identifier'], s['ownership_transfer_date']), [])
            p = s.get('purchase_price_amount')
            dn = f'deed_old{k}.json'
            dd = J(dn) if dn in names else None
            ok = any(((x[0] or 0) > 0 and p == x[0] or (not x[0] and p is None)) and (dd is None or (dd['book'] == x[1] and dd['page'] == x[2] and x[3] == s['ownership_transfer_date'])) for x in c)
            if not ok: fail(f, nm, s, dd)
    pid = f[:-4]
    for kind in ('person', 'company'):
        fn = f'{kind}_1.json'
        if len(pid) == 7 and fn in names:
            n += 1; rec = J(fn)
            if pid in gis:
                ok = rec == gis[pid]['owner_record']
            else:
                o = owners[pid]['owner']
                ok = o['kind'] == kind and (rec['name'] == o['name'] if kind == 'company' else (rec['first_name'], rec['last_name'], rec['middle_name'], rec['suffix_name']) == (o['first_name'], o['last_name'], o['middle_name'], o['suffix_name']))
            if not ok: fail(f, fn)
print(json.dumps({'records_checked': n, 'mismatches': bad}))
