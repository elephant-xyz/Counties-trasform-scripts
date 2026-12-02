#!/usr/bin/env python3
import os
"""One GET per permit type with an empty number: records 'Permits found' and the first 10 numbers, flags non 'YYYY-' numbers."""
import json,re,importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('es',os.environ['WAKE_WORK_DIR'] + '/track-b/scripts/apex-esuite.py')
es=importlib.util.module_from_spec(spec); spec.loader.exec_module(es)
out=Path('type-sweep'); c=es.Client(out,base='https://esuite.fuquay-varina.org/esuite.permits/AdvancedSearchPage/AdvancedSearch.aspx')
f=open(out/'types.ndjson','a')
for v,n in json.load(open('permit-types.json')):
    if v=='-1': continue
    try: p=es.Client.parse(c.get(c.url('',v)))
    except es.Stop as e: print('STOP',e); break
    nums=[x['number'] for x in p['rows']]; odd=[x for x in nums if x and not re.match(r'\d{4}-',x)]
    f.write(json.dumps({'type_id':v,'type':n,'found':p['found'],'first':nums,'non_yyyy':odd,'url':c.url('',v)})+'\n'); f.flush()
    print(v,n,p['found'],'ODD' if odd else '',odd[:3])
