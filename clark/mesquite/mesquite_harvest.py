"""Mesquite NV (MagnetGov onlinegovt.com) public Case Status permit grid -> raw pages + receipts. No CSV export (CAPTCHA-gated), grid only.
usage: mesquite_harvest.py <out_dir> [page_size] [max_pages]"""
import requests, sys, os, time, json, hashlib, datetime, gzip, urllib.parse
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
out = sys.argv[1]; ps = int(sys.argv[2]) if len(sys.argv) > 2 else 1000; maxp = int(sys.argv[3]) if len(sys.argv) > 3 else 10**6
os.makedirs(out + '/pages', exist_ok=True)
S = requests.Session(); S.headers['User-Agent'] = UA
now = lambda: datetime.datetime.utcnow().isoformat(timespec='milliseconds') + 'Z'
r0 = S.get('https://mesquite.onlinegovt.com/case_status/', timeout=60)
rec = open(out + '/receipts.ndjson', 'a')
rec.write(json.dumps({'kind': 'landing', 'request': {'method': 'GET', 'url': r0.url}, 'response': {'status': r0.status_code, 'bytes': len(r0.content), 'sha256': hashlib.sha256(r0.content).hexdigest()}, 'fetchedAt': now()}) + '\n')
seen = set(); start = 0; page = 0; total = None
while page < maxp:
    q = {'sEcho': page + 1, 'iColumns': 17, 'sColumns': ',' * 16, 'iDisplayStart': start, 'iDisplayLength': ps, 'sSearch': '', 'bRegex': 'false', 'user_data': 'section=permits'}
    for i in range(17): q.update({f'mDataProp_{i}': i, f'sSearch_{i}': '', f'bRegex_{i}': 'false', f'bSearchable_{i}': 'true' if i < 16 else 'false'})
    url = 'https://mesquite.onlinegovt.com/case_status/data/?' + urllib.parse.urlencode(q)
    for attempt in range(6):
        time.sleep(3); t0 = time.time()
        try:
            r = S.get(url, timeout=180)
            if r.status_code == 200: break
            print('status', r.status_code, flush=True)
        except Exception as e: print('err', e, flush=True)
        time.sleep(60 * (attempt + 1))
    else:
        print('giving up at', start); break
    b = r.content; d = json.loads(r.text.strip())
    total = d.get('iTotalRecords'); rows = d.get('aaData') or []
    fn = f'pages/p{page:04d}.json.gz'
    with gzip.open(f'{out}/{fn}', 'wb') as fh: fh.write(b)
    new = sum(1 for x in rows if x[-1] not in seen); seen.update(x[-1] for x in rows)
    rec.write(json.dumps({'kind': 'grid_page', 'page': page, 'iDisplayStart': start, 'iDisplayLength': ps, 'path': fn, 'rows': len(rows), 'new_ids': new, 'iTotalRecords': total,
        'request': {'method': 'GET', 'url': url}, 'response': {'status': r.status_code, 'contentType': r.headers.get('content-type'), 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(), 'elapsedMs': int((time.time()-t0)*1000)}, 'fetchedAt': now()}) + '\n'); rec.flush()
    print(now(), 'page', page, 'start', start, 'rows', len(rows), 'new', new, 'distinct', len(seen), 'total', total, 'ms', int((time.time()-t0)*1000), flush=True)
    if not rows: break
    start += ps; page += 1
    if start >= total: break
json.dump({'distinct_ids': len(seen), 'iTotalRecords': total, 'finishedAt': now()}, open(out + '/summary.json', 'w'))
print('done distinct', len(seen), 'total', total)
