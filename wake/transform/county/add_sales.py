#!/usr/bin/env python3
"""Append past sales to the Wake property outputs without touching any existing record.

Sources (both official Wake Tax Administration bulk files, one directed GET each, receipts in source/):
  Q  Qualified_Sales_Past_24Months.xlsx  (REID, SALE_DEED_BOOK, SALE_DEED_PAGE, SALE_PRICE, SALE_DATE)
  L  RealEstData11252026.zip, Land Sale Price (cols 239-250) and Land Sale Date (cols 251-260), card 1

Property key: the REID (the account key of both files). A REID on a published polygon maps to that
published property (id = PIN); a REID that is an added roll account maps to its own property (id = REID).

Only these lexicon fields are written: sales_history.ownership_transfer_date, .purchase_price_amount;
deed.book, .page; plus source_http_request and request_identifier (= REID, the source's own key).
SALE_TYPE (Land/Package) and the qualified flags are NOT mapped (no lexicon field, not approved).

Dedupe: a candidate is skipped when its property already has a transfer on the same date: the property's
existing sales_history (published or written by assessor.mjs), or a sale already added from either new
source. Order: Q before L (Q carries the deed book/page), rows of Q in file order.
Existing files are copied byte for byte; only the County data-group root gains relationship links.

usage: add_sales.py <in-dir> <out-dir> <reid2prop.tsv> [--only ids] [--stats out.json]
"""
import json, os, re, sys, zipfile, datetime, collections
sys.path.insert(0, os.path.dirname(__file__))
import xlsx_rows

COUNTY = 'bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq'
SRC = os.path.join(os.path.dirname(__file__), '..', 'source')
TODAY = '2026-11-26'
st = collections.Counter()


def receipt(name):
    r = json.load(open(f'{SRC}/{name}.receipt.json'))
    return {'method': 'GET', 'url': r['request']['url']}


def valid_date(d):
    if not d or not re.fullmatch(r'\d{4}-\d\d-\d\d', d):
        return None, 'date_empty_or_malformed'
    try:
        datetime.date.fromisoformat(d)
    except ValueError:
        return None, 'date_invalid'
    if d < '1800-01-01' or d > TODAY:
        return None, 'date_placeholder_or_out_of_range'
    return d, None


def price_of(v):
    v = (v or '').strip()
    if not re.fullmatch(r'\d+(\.\d+)?([eE][+]?\d+)?', v):  # xlsx numeric cells may be written as 1e+06
        return None, 'price_empty'
    p = float(v)
    if p <= 0:
        return None, 'price_zero'
    return (int(p) if p == int(p) else p), None


def load_candidates(reid2prop):
    cand = collections.defaultdict(list)  # prop id -> [(src, reid, date, price, book, page)]
    # Q: qualified sales
    req_q = receipt('Qualified_Sales_Past_24Months.xlsx')
    it = xlsx_rows.rows(f'{SRC}/Qualified_Sales_Past_24Months.xlsx')
    head = next(it); ix = {k: i for i, k in enumerate(head)}
    for r in it:
        if not r:
            continue
        g = lambda k: (r[ix[k]] if ix[k] < len(r) else '').strip()
        st['Q_rows'] += 1
        reid = g('REID')
        prop = reid2prop.get(reid)
        if prop is None:
            st['Q_skip_account_not_in_build'] += 1; continue
        serial = g('SALE_DATE')
        d = (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(serial)))).isoformat() if re.fullmatch(r'\d+(\.0+)?', serial) else None
        d, why = valid_date(d)
        if why:
            st[f'Q_skip_{why}'] += 1; continue
        p, pwhy = price_of(g('SALE_PRICE'))
        if pwhy:
            st[f'Q_no_price_{pwhy}'] += 1
        book, page = g('SALE_DEED_BOOK'), g('SALE_DEED_PAGE')
        if not (book and page and not re.fullmatch(r'0*', book)):
            book = page = None; st['Q_no_deed_book_page'] += 1
        cand[prop].append(('Q', reid, d, p, book, page, req_q))
    # L: land sales, card 1 of each account
    req_l = receipt('RealEstData11252026.zip')
    card1 = {}
    with zipfile.ZipFile(f'{SRC}/RealEstData11252026.zip').open('RealEstData11252026.txt') as f:
        for raw in f:
            s = raw.decode('latin1').rstrip('\r\n')
            if not s:
                continue
            reid = s[175:182].strip(); card = int(s[182:185].strip() or 0)
            if reid not in card1 or card < card1[reid][0]:
                card1[reid] = (card, s[238:250].strip(), s[250:260].strip())
    for reid, (_, price, date) in sorted(card1.items()):
        st['L_accounts_read'] += 1
        if not date:
            st['L_accounts_without_land_sale_date'] += 1; continue
        st['L_accounts_with_land_sale_date'] += 1
        prop = reid2prop.get(reid)
        if prop is None:
            st['L_skip_account_not_in_build'] += 1; continue
        d, why = valid_date(date)
        if why:
            st[f'L_skip_{why}'] += 1; continue
        p, pwhy = price_of(price)
        if pwhy:
            st[f'L_no_price_{pwhy}'] += 1
        cand[prop].append(('L', reid, d, p, None, None, req_l))
    return cand


def rewrite(zin, zout, sales):
    with zipfile.ZipFile(zin) as z:
        files = {n: z.read(n) for n in z.namelist()}
    have = {}  # date -> origin: 'existing' or the source that added it
    for n, b in files.items():
        if re.fullmatch(r'sales_history(_\d+)?\.json', n):
            have[json.loads(b)['ownership_transfer_date']] = 'existing'
    root = json.loads(files[f'{COUNTY}.json'])
    rels = root['relationships']
    added = []
    for (src, reid, d, p, book, page, req) in sales:
        if d in have:
            o = have[d]
            st[f'{src}_skip_same_date_' + ('existing_transfer' if o == 'existing' else 'same_source_duplicate' if o == src else 'other_new_source')] += 1
            continue
        have[d] = src; added.append((src, reid, d))
        k = len(added)
        base = {'source_http_request': req, 'request_identifier': reid}
        sh = {**base, 'ownership_transfer_date': d, **({'purchase_price_amount': p} if p is not None else {})}
        sn, rn = f'sales_history_add{k}.json', f'relationship_property_has_sales_history_add{k}.json'
        assert sn not in files and rn not in files
        files[sn] = json.dumps(sh).encode()
        files[rn] = json.dumps({'from': {'/': './property.json'}, 'to': {'/': './' + sn}}).encode()
        rels.setdefault('property_has_sales_history', []).append({'/': './' + rn})
        st[f'{src}_added_sales'] += 1
        st[f'{src}_added_with_price'] += p is not None
        if book:
            dn, drn = f'deed_add{k}.json', f'relationship_sales_history_has_deed_add{k}.json'
            files[dn] = json.dumps({**base, 'book': book, 'page': page}).encode()
            files[drn] = json.dumps({'from': {'/': './' + sn}, 'to': {'/': './' + dn}}).encode()
            rels.setdefault('sales_history_has_deed', []).append({'/': './' + drn})
            st[f'{src}_added_deeds'] += 1
    if not added:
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
    cand = load_candidates(reid2prop)
    os.makedirs(out, exist_ok=True)
    props_gain = collections.Counter()
    for f in sorted(os.listdir(src)):
        if not f.endswith('.zip'):
            continue
        pid = f[:-4]
        if only is not None and pid not in only:
            continue
        dst = f'{out}/{f}'
        if pid in cand and rewrite(f'{src}/{f}', dst, cand[pid]):
            props_gain['gis' if len(pid) == 10 else 'added'] += 1
        else:
            os.link(f'{src}/{f}', dst)
    st.update({f'properties_gaining_sales_{k}': v for k, v in props_gain.items()})
    out_s = dict(sorted(st.items()))
    print(json.dumps(out_s, indent=1))
    if statsf:
        json.dump(out_s, open(statsf, 'w'), indent=1)


if __name__ == '__main__':
    main()
