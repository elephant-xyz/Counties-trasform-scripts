"""Mesquite permit grid harvested by Permit Date month windows (stable partitions). Raw + receipts.
usage: mesquite_windows.py <out_dir> <start_year> <end_year>"""
import requests, sys, os, time, json, hashlib, datetime, gzip, urllib.parse, calendar
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
out, y0, y1 = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
os.makedirs(out + '/windows', exist_ok=True)
S = requests.Session(); S.headers['User-Agent'] = UA
now = lambda: datetime.datetime.utcnow().isoformat(timespec='milliseconds') + 'Z'
S.get('https://mesquite.onlinegovt.com/case_status/', timeout=60)
rec = open(out + '/receipts.ndjson', 'a'); seen = set()
def fetch(ud, start, ps):
    q = {'sEcho': 1, 'iColumns': 17, 'sColumns': ',' * 16, 'iDisplayStart': start, 'iDisplayLength': ps, 'sSearch': '', 'bRegex': 'false', 'user_data': ud, 'sRangeSeparator': '~'}
    for i in range(17): q.update({f'mDataProp_{i}': i, f'sSearch_{i}': '', f'bRegex_{i}': 'false', f'bSearchable_{i}': 'true' if i < 16 else 'false'})
    url = 'https://mesquite.onlinegovt.com/case_status/data/?' + urllib.parse.urlencode(q)
    for attempt in range(6):
        time.sleep(3); t0 = time.time()
        try:
            r = S.get(url, timeout=180)
            if r.status_code == 200: return url, r, int((time.time() - t0) * 1000)
            print('status', r.status_code, flush=True)
        except Exception as e: print('err', e, flush=True)
        time.sleep(60 * (attempt + 1))
    raise SystemExit('giving up ' + ud)
for y in range(y0, y1 + 1):
    for m in range(1, 13):
        a = f'{y}-{m:02d}-01'; b = f'{y}-{m:02d}-{calendar.monthrange(y, m)[1]:02d}'
        if a > datetime.date.today().isoformat(): break
        fn = f'windows/{y}-{m:02d}.json.gz'
        if os.path.exists(f'{out}/{fn}'): continue
        ud = f'section=permits&start_date={a}~{b}'; pages = []; start = 0
        while True:
            url, r, ms = fetch(ud, start, 1000); d = json.loads(r.text.strip()); rows = d.get('aaData') or []
            pages.append({'request': {'method': 'GET', 'url': url}, 'response': {'status': r.status_code, 'bytes': len(r.content), 'sha256': hashlib.sha256(r.content).hexdigest(), 'elapsedMs': ms}, 'fetchedAt': now(), 'bodyText': r.text, 'iTotalDisplayRecords': d.get('iTotalDisplayRecords')})
            start += 1000
            if start >= int(d.get('iTotalDisplayRecords') or 0) or not rows: break
        with gzip.open(f'{out}/{fn}', 'wt') as fh: json.dump({'window': [a, b], 'pages': pages}, fh)
        n = sum(len(json.loads(p['bodyText'].strip())['aaData']) for p in pages)
        for p in pages: seen.update(x[-1] for x in json.loads(p['bodyText'].strip())['aaData'])
        rec.write(json.dumps({'kind': 'window', 'window': [a, b], 'path': fn, 'rows': n, 'display_total': pages[0]['iTotalDisplayRecords'], 'receipts': [{k: p[k] for k in ('request', 'response', 'fetchedAt')} for p in pages]}) + '\n'); rec.flush()
        if n: print(now(), a, b, 'rows', n, 'display_total', pages[0]['iTotalDisplayRecords'], 'distinct_so_far', len(seen), flush=True)
print('done distinct', len(seen))
