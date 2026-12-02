import sys, json, re, time, gzip, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'capture')); import webpermit as wp
OUT = os.path.join(os.environ['MECKLENBURG_WORK_DIR'], 'work', 'sweep', 'a2')
c = wp.Client()
def rows(page):
    out = []
    for r in re.findall(r'<tr[^>]*>(.*?)</tr>', page, flags=re.S):
        cs = [x for x in (wp.text(t).strip() for t in re.findall(r'<td[^>]*>(.*?)</td>', r, flags=re.S)) if x]
        num = next((x for x in cs if re.fullmatch(r'[A-Z]\d{7}', x)), None)
        if num: i = cs.index(num); out.append((num, cs[i+1] if i+1 < len(cs) else None, cs[i+2] if i+2 < len(cs) else None))
    return out
res = []
for v in sys.argv[1:]:
    t = time.time(); st, p = c.search('SearchByPermit', ExternalFileNum=v); rs = rows(p)
    kind = 'rows' if rs else ('none' if 'No permits were found' in p else ('ORA' if 'ORA-' in p else 'other'))
    gzip.open(f'{OUT}/resp-{v}.html.gz', 'wb').write(p.encode())
    r = {'q': v, 'status': st, 'result': kind, 'n': len(rs), 'first': rs[:2], 'last': rs[-1:] }; res.append(r); print(json.dumps(r)[:300], flush=True)
    if kind == 'other': print('STOP unexpected page'); break
    time.sleep(max(0, 1.0 - (time.time() - t)))
open(f'{OUT}/probe-{int(time.time())}.json', 'w').write(json.dumps({'requests': c.requests, 'results': res}))
print('requests', c.requests)
