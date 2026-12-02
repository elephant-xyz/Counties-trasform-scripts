#!/usr/bin/env python3
"""eSuite address search by form POST (public search, same as a browser): GET the search page, POST txtServiceAddress + Search.
Usage: esuite-addr-post.py <out> <address-string>..."""
import json, sys, importlib.util, urllib.parse, re
from pathlib import Path
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('es', HERE / 'apex-esuite.py'); es = importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
BASE = 'https://eutil.wakeforestnc.gov/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx'
P = 'ctl00$ctl00$Content$DefaultContent$'
out = Path(sys.argv[1]); c = es.Client(out, base=BASE); res = open(out / 'post-results.ndjson', 'a')
s = c.get(BASE)
for a in sys.argv[2:]:
    f = es.Client.form(s); f[P + 'txtServiceAddress'] = a; f[P + 'txtPermitNumber'] = ''; f[P + 'ddlPermitType'] = '-1'; f[P + 'btnSearch'] = 'Search'
    f['__EVENTTARGET'] = ''; f['__EVENTARGUMENT'] = ''
    try: s2 = c.get(BASE, urllib.parse.urlencode(f).encode())
    except es.Stop as e: print('STOP', e); sys.exit(3)
    p = es.Client.parse(s2); err = re.search(r'unique address[^<]*', s2)
    res.write(json.dumps({'address': a, 'found': p['found'], 'rows': p['rows'], 'error': err.group(0) if err else None, 'n': c.n}) + '\n'); res.flush()
    print(repr(a), p['found'], len(p['rows']), err.group(0) if err else '', [x['number'] for x in p['rows']][:5])
    s = s2
