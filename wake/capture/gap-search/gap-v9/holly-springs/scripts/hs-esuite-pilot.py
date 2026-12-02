#!/usr/bin/env python3
"""Holly Springs eSuite Public Information Search: ADDRESS pilot on the v9 no-permit target list.
Samples target properties (seeded, stratified by segment), searches serviceAddress='<house#> <street>' (all permit
types), and records whether any returned row's address equals the target address (house number + street name).
Search rows only; never opens ContractorPermitDetails (login). 1 request / 2.5 s; stops on 403/429/CAPTCHA/login.
Client: apex-esuite.py (copied from track-b/scripts, unchanged).
Usage: hs-esuite-pilot.py <out-dir> <n_2000plus> <n_pre2000> <n_condo> [seed]
"""
import csv, json, random, re, sys, time, urllib.parse, importlib.util
from pathlib import Path
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('es', HERE / 'apex-esuite.py'); es = importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
BASE = 'https://esuite.hollyspringsnc.us/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx'
TARGETS = HERE.parent.parent / 'holly-springs-no-permit.csv'

SUF = {'DRIVE': 'DR', 'STREET': 'ST', 'ROAD': 'RD', 'LANE': 'LN', 'COURT': 'CT', 'AVENUE': 'AVE', 'WAY': 'WAY', 'PLACE': 'PL',
       'CIRCLE': 'CIR', 'TRAIL': 'TRL', 'BOULEVARD': 'BLVD', 'PARKWAY': 'PKWY', 'TERRACE': 'TER', 'LOOP': 'LOOP', 'RUN': 'RUN'}

def norm(a):
    """'123 N Main ST Holly Springs, NC 27540' or '123 N MAIN ST, HOLLY SPRINGS, NC 27540' -> '123 N MAIN ST' (upper, no city/unit)."""
    a = (a or '').upper().replace(',', ' ')
    a = re.split(r'\bHOLLY SPRINGS\b|\bFUQUAY|\bAPEX\b|\bRALEIGH\b|\bNEW HILL\b', a)[0]
    t = [SUF.get(w, w) for w in a.split()]
    return ' '.join(t)

def key(a):
    t = norm(a).split()
    return ' '.join(t[:-1]) if len(t) > 2 and t[-1] in set(SUF.values()) else ' '.join(t)  # house# + street name (suffix dropped)

class C(es.Client):
    def url_addr(self, addr):
        return self.base + '?' + urllib.parse.urlencode({'permitNumber': '', 'permitType': '-1', 'serviceAddress': addr})
    def search_addr(self, addr):
        u = self.url_addr(addr); s = self.get(u); r = self.parse(s)
        return {'found': r['found'], 'rows': r['rows'], 'url': u, 'requests': 1}

def main():
    out = Path(sys.argv[1]); n1, n2, n3 = map(int, sys.argv[2:5]); seed = int(sys.argv[5]) if len(sys.argv) > 5 else 20261128
    rows = list(csv.DictReader(open(TARGETS)))
    rnd = random.Random(seed); sample = []
    for seg, n in (('built_2000_plus', n1), ('built_before_2000', n2), ('condo_unit_on_covered_pin', n3)):
        pool = [r for r in rows if r['segment'] == seg and re.match(r'^[1-9]\d*\s', r['address'])]
        sample += rnd.sample(pool, min(n, len(pool)))
    c = C(out, gap=2.5, base=BASE); res = open(out / 'pilot-results.ndjson', 'a'); done = set()
    if (out / 'pilot-results.ndjson').exists():
        done = {json.loads(l)['reid'] for l in open(out / 'pilot-results.ndjson')}
    try:
        for r in sample:
            if r['reid'] in done: continue
            q = norm(r['address']); q = ' '.join(q.split()[:-1]) if len(q.split()) > 2 else q  # '<house#> <street name>' contains-filter
            x = c.search_addr(q); k = key(r['address'])
            hits = [y for y in x['rows'] if key(y['address']) == k]
            res.write(json.dumps({'reid': r['reid'], 'pin': r['pin'], 'segment': r['segment'], 'year_built': r['year_built'], 'query': q,
                                  'request': x['url'], 'found': x['found'], 'rows_shown': len(x['rows']), 'exact_hits': len(hits),
                                  'hit_numbers': [y['number'] for y in hits][:20], 'hit_types': sorted({y['type'] or '' for y in hits})}) + '\n'); res.flush()
    except es.Stop as e:
        print('STOP:', e); sys.exit(3)

if __name__ == '__main__':
    main()
