#!/usr/bin/env python3
"""Independent check: every sales_history_add / deed_add record in the given zips equals a source row.
usage: check_added_sales.py <zip-dir> [ids-file]"""
import sys, os, json, zipfile, datetime
sys.path.insert(0, os.path.dirname(__file__))
import xlsx_rows
SRC = os.path.join(os.path.dirname(__file__), '..', 'source')
q = set()
it = xlsx_rows.rows(f'{SRC}/Qualified_Sales_Past_24Months.xlsx'); h = next(it); ix = {k: i for i, k in enumerate(h)}
for r in it:
    g = lambda k: (r[ix[k]] if ix[k] < len(r) else '').strip()
    d = (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(g('SALE_DATE'))))).isoformat()
    p = float(g('SALE_PRICE') or 0)
    q.add((g('REID'), d, p if p > 0 else None, g('SALE_DEED_BOOK'), g('SALE_DEED_PAGE')))
land = {}
for raw in zipfile.ZipFile(f'{SRC}/RealEstData11252026.zip').open('RealEstData11252026.txt'):
    s = raw.decode('latin1'); reid = s[175:182].strip(); card = int(s[182:185])
    if reid not in land or card < land[reid][0]:
        p = int(s[238:250].strip() or 0)
        land[reid] = (card, s[250:260].strip(), p if p > 0 else None)
zd = sys.argv[1]
ids = [l.strip() + '.zip' for l in open(sys.argv[2])] if len(sys.argv) > 2 else os.listdir(zd)
n = bad = 0
for f in ids:
    z = zipfile.ZipFile(f'{zd}/{f}'); names = z.namelist()
    for nm in names:
        if not nm.startswith('sales_history_add'):
            continue
        k = nm[len('sales_history_add'):-5]
        sh = json.loads(z.read(nm)); n += 1
        reid, d, p = sh['request_identifier'], sh['ownership_transfer_date'], sh.get('purchase_price_amount')
        if 'Qualified' in sh['source_http_request']['url']:
            dd = f'deed_add{k}.json'
            b, pg = (json.loads(z.read(dd))['book'], json.loads(z.read(dd))['page']) if dd in names else ('', '')
            ok = (reid, d, float(p) if p is not None else None, b, pg) in q
        else:
            ok = land.get(reid, (0, None, None))[1:] == (d, p) and f'deed_add{k}.json' not in names
        if not ok:
            bad += 1; print('MISMATCH', f, nm, sh)
print(json.dumps({'added_records_checked': n, 'mismatches': bad}))
