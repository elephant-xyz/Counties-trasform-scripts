#!/usr/bin/env python3
"""out3 additions on top of the out2 property outputs. No existing file changes, except that the County
data-group root gains relationship links.

1. Older sales from the Dec2023 and Nov2019 rolls (card 01): package sale (Total Sale Price/Date) and land
   sale (Land Sale Price/Date). sales_history {ownership_transfer_date, purchase_price_amount when > 0};
   deed {book, page} only when Deed Book/Page are present and numeric and Deed Date == the sale date.
   Dedupe: skip when the property already has a transfer on that date (out2) or one already added here;
   skip when an existing out2 transfer of the property lies within 31 days (not equal) of the date.
   Order: 2023 package, 2023 land, 2019 package, 2019 land.
2. Tax year 2026 from the Tax Bill File (Real_Estate_Full853_11242026): one tax record per bill with
   Tax Year = Year For = 2026, request_identifier <REID>:<account>:<billing type> (several bills on one
   REID stay separate records). Delinquent prior-year bills and 2026 bills for an earlier Year For are not
   written.
3. Tax year 2023 / 2019 from the Dec2023 / Nov2019 rolls (year from the file title), card 01,
   building + land, only where building + land > 0.
request_identifier is the REID (bills: REID:account:billing type); source_http_request the file URL.

usage: add_rolls_tax.py <in-dir> <out-dir> <reid2prop.tsv> [--only ids] [--stats out.json]
"""
import csv, gzip, json, os, re, sys, zipfile, datetime, collections

COUNTY = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq'
SRC = os.path.join(os.path.dirname(__file__), '..', 'source', 'rolls')
TODAY = datetime.date(2026, 11, 26)
st = collections.Counter()


def url(name):
    return {'method': 'GET', 'url': json.load(open(f'{SRC}/{name}.receipt.json'))['request']['url']}


def serial(v):
    v = (v or '').strip()
    if not re.fullmatch(r'\d+(\.0+)?', v) or int(float(v)) <= 0:
        return None
    return datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(v)))


def num(v):
    v = (v or '').strip()
    try:
        x = float(v)
    except ValueError:
        return None
    return int(x) if x == int(x) else round(x, 2)


TAXNULL = {'monthly_tax_amount': None, 'period_start_date': None, 'period_end_date': None}


def load(reid2prop):
    sales = collections.defaultdict(list)   # prop -> [(tag, reid, date, price, book, page, req)]
    taxes = collections.defaultdict(list)   # prop -> [(tag, record)]
    for yr, name in ((2023, 'Real_Est_Data_Final_Dec2023.xlsx'), (2019, 'Real_Est_Data_Final_Nov2019.xlsx')):
        req = url(name)
        tag = f'roll{yr}'
        rows = [r for r in csv.DictReader(gzip.open(f'{SRC}/roll_{name[20:27]}.csv.gz', 'rt')) if r['card'] == '01']
        st[f'{tag}_card01_rows'] = len(rows)
        seen = set()
        for kind, pk, dk in (('package', 'total_sale_price', 'total_sale_date'), ('land', 'land_sale_price', 'land_sale_date')):
            for r in rows:
                reid = r['reid'].strip()
                if not r[dk]:
                    continue
                st[f'{tag}_{kind}_sales_with_date'] += 1
                d = serial(r[dk])
                if d is None or d.year < 1800 or d > TODAY:
                    st[f'{tag}_{kind}_skip_placeholder_or_bad_date'] += 1; continue
                prop = reid2prop.get(reid)
                if prop is None:
                    st[f'{tag}_{kind}_skip_account_not_in_build'] += 1; continue
                p = num(r[pk])
                if not p or p <= 0:
                    p = None; st[f'{tag}_{kind}_no_price_zero_or_empty'] += 1
                book, page, dd = (r['deed_book'] or '').strip(), (r['deed_page'] or '').strip(), serial(r['deed_date'])
                deed = bool(book and page and dd == d)
                if deed and not (book.isdigit() and page.isdigit() and int(book) > 0):
                    st[f'{tag}_{kind}_deed_not_numeric_not_written'] += 1; deed = False
                sales[prop].append((f'{tag}_{kind}', reid, d.isoformat(), p, book if deed else None, page if deed else None, req))
        for r in rows:
            reid = r['reid'].strip()
            if reid in seen:
                st[f'{tag}_tax_skip_duplicate_card01'] += 1; continue
            seen.add(reid)
            b, l = num(r['bldg_value']) or 0, num(r['land_value']) or 0
            if b + l <= 0:
                st[f'tax{yr}_skip_total_not_positive'] += 1; continue
            prop = reid2prop.get(reid)
            if prop is None:
                st[f'tax{yr}_skip_account_not_in_build'] += 1; continue
            taxes[prop].append((f'tax{yr}', {'source_http_request': req, 'request_identifier': reid, 'tax_year': yr,
                                             'property_building_amount': b, 'property_land_amount': l,
                                             'property_assessed_value_amount': b + l, **TAXNULL}))
    req = url('Real_Estate_Full853_11242026.zip')
    for r in csv.DictReader(gzip.open(f'{SRC}/taxbill.csv.gz', 'rt')):
        st['bill_rows'] += 1
        if r['tax_year'] != '2026':
            st['bill_skip_delinquent_prior_tax_year'] += 1; continue
        if r['year_for'] != '2026':
            st['bill_skip_2026_bill_for_earlier_year'] += 1; continue
        reid = r['reid'].strip()
        prop = reid2prop.get(reid)
        if prop is None:
            st['bill2026_skip_account_not_in_build'] += 1; continue
        rec = {'source_http_request': req, 'request_identifier': f"{reid}:{r['account']}:{r['billing_type']}", 'tax_year': 2026,
               'property_building_amount': num(r['building_value']), 'property_land_amount': num(r['land_value']),
               'property_assessed_value_amount': num(r['total_real_value']), 'property_taxable_value_amount': num(r['net_billable_value']),
               'yearly_tax_amount': num(r['total_billed']), **TAXNULL}
        relief = num(r['tax_relief_value'])
        if relief and relief > 0:
            rec['property_exemption_amount'] = relief; st['bill2026_with_exemption'] += 1
        taxes[prop].append(('tax2026', rec))
    return sales, taxes


def rewrite(zin, zout, sales, taxes):
    with zipfile.ZipFile(zin) as z:
        files = {n: z.read(n) for n in z.namelist()}
    existing = {}
    for n, b in files.items():
        if re.fullmatch(r'sales_history(_\w+)?\.json', n):
            d0 = json.loads(b).get('ownership_transfer_date')
            if d0:  # a transfer without a date (kept as is) takes part in no date comparison
                existing[d0] = 'existing'
    ex_dates = [datetime.date.fromisoformat(d) for d in existing]
    root = json.loads(files[f'{COUNTY}.json']); rels = root['relationships']
    have = dict(existing); k = 0; changed = False
    for (tag, reid, d, p, book, page, req) in sales:
        if d in have:
            st[f'{tag}_skip_same_date_' + ('existing_out2' if have[d] == 'existing' else 'added_here')] += 1; continue
        dd = datetime.date.fromisoformat(d)
        if any(abs((dd - e).days) <= 31 for e in ex_dates):
            st[f'{tag}_skip_within_31_days_of_existing'] += 1; continue
        have[d] = tag; k += 1; changed = True
        base = {'source_http_request': req, 'request_identifier': reid}
        sn, rn = f'sales_history_old{k}.json', f'relationship_property_has_sales_history_old{k}.json'
        assert sn not in files
        files[sn] = json.dumps({**base, 'ownership_transfer_date': d, **({'purchase_price_amount': p} if p is not None else {})}).encode()
        files[rn] = json.dumps({'from': {'/': './property.json'}, 'to': {'/': './' + sn}}).encode()
        rels.setdefault('property_has_sales_history', []).append({'/': './' + rn})
        st[f'{tag}_added'] += 1; st[f'{tag}_added_with_price'] += p is not None
        if book:
            dn, drn = f'deed_old{k}.json', f'relationship_sales_history_has_deed_old{k}.json'
            files[dn] = json.dumps({**base, 'book': book, 'page': page}).encode()
            files[drn] = json.dumps({'from': {'/': './' + sn}, 'to': {'/': './' + dn}}).encode()
            rels.setdefault('sales_history_has_deed', []).append({'/': './' + drn})
            st[f'{tag}_added_deeds'] += 1
    for j, (tag, rec) in enumerate(taxes, 1):
        tn, rn = f'tax_add{j}.json', f'relationship_property_has_tax_add{j}.json'
        assert tn not in files
        files[tn] = json.dumps(rec).encode()
        files[rn] = json.dumps({'from': {'/': './property.json'}, 'to': {'/': './' + tn}}).encode()
        rels.setdefault('property_has_tax', []).append({'/': './' + rn})
        st[f'{tag}_added'] += 1; changed = True
    if not changed:
        return False
    files[f'{COUNTY}.json'] = json.dumps(root).encode()
    with zipfile.ZipFile(zout, 'w', zipfile.ZIP_DEFLATED) as z:
        for n in sorted(files):
            z.writestr(n, files[n])
    return True


def main():
    a = sys.argv[1:]
    src, out, mapf = a[0], a[1], a[2]
    only = set(a[a.index('--only') + 1].split(',')) if '--only' in a else None
    statsf = a[a.index('--stats') + 1] if '--stats' in a else None
    reid2prop = dict(l.rstrip('\n').split('\t') for l in open(mapf))
    sales, taxes = load(reid2prop)
    os.makedirs(out, exist_ok=True)
    gain = collections.Counter()
    for f in sorted(os.listdir(src)):
        if not f.endswith('.zip'):
            continue
        pid = f[:-4]
        if only is not None and pid not in only:
            continue
        if (pid in sales or pid in taxes) and rewrite(f'{src}/{f}', f'{out}/{f}', sales.get(pid, []), taxes.get(pid, [])):
            gain['gis' if len(pid) == 10 else 'added'] += 1
            for t in {t for t, _ in taxes.get(pid, [])}:
                gain[f'{t}_properties'] += 1
            if sum(1 for t, _ in taxes.get(pid, []) if t == 'tax2026') > 1:
                gain['tax2026_properties_with_several_bills'] += 1
        else:
            os.link(f'{src}/{f}', f'{out}/{f}')
    st.update({f'properties_changed_{k}': v for k, v in gain.items()})
    o = dict(sorted(st.items()))
    print(json.dumps(o, indent=1))
    if statsf:
        json.dump(o, open(statsf, 'w'), indent=1)


if __name__ == '__main__':
    main()
