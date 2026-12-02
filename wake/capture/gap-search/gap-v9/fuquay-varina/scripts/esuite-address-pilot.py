#!/usr/bin/env python3
import os
"""Diagnostic pilot: eSuite Public Search by service address for target properties (search rows only, 1 req / 2 s).
usage: esuite-address-pilot.py <sample.csv> <out-dir>. Reuses track-b/scripts/apex-esuite.py Client read-only."""
import csv,json,sys,re,importlib.util,urllib.parse
from pathlib import Path
spec=importlib.util.spec_from_file_location('es',os.environ['WAKE_WORK_DIR'] + '/track-b/scripts/apex-esuite.py')
es=importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
BASE='https://esuite.fuquay-varina.org/esuite.permits/AdvancedSearchPage/AdvancedSearch.aspx'
out=Path(sys.argv[2]); c=es.Client(out,base=BASE)
res=open(out/'results.ndjson','a')
for r in csv.DictReader(open(sys.argv[1])):
    a=r['address'].split(',')[0].strip()
    a=re.sub(r'\s+\d+[A-Z]?$','',a) if r['segment']=='condo_unit_on_covered_pin' else a
    u=BASE+'?'+urllib.parse.urlencode({'permitNumber':'','permitType':'-1','serviceAddress':a})
    try: s=c.get(u)
    except es.Stop as e: print('STOP',e); break
    p=es.Client.parse(s)
    res.write(json.dumps({'pin':r['pin'],'segment':r['segment'],'year_built':r['year_built'],'query':a,'url':u,'found':p['found'],'rows':p['rows']})+'\n'); res.flush()
    print(r['year_built'],a,'->',p['found'],[x['number'] for x in p['rows']][:5])
