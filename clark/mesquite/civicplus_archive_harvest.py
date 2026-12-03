"""Harvest every document in given CivicPlus Archive Center modules (AMIDs) with receipts. Raw only.
usage: civicplus_archive_harvest.py <base_url> <out_dir> <AMID> [<AMID>...]"""
import requests, re, html, sys, os, time, json, hashlib, datetime
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
base, out, amids = sys.argv[1].rstrip('/'), sys.argv[2], sys.argv[3:]
os.makedirs(out + '/files', exist_ok=True)
S = requests.Session(); S.headers['User-Agent'] = UA
now = lambda: datetime.datetime.utcnow().isoformat(timespec='milliseconds') + 'Z'
rec = open(out + '/receipts.ndjson', 'a')
done = set()
if os.path.exists(out + '/receipts.ndjson'):
    for l in open(out + '/receipts.ndjson'):
        d = json.loads(l)
        if d.get('kind') == 'document' and d['response']['status'] == 200: done.add(d['adid'])
def get(url):
    time.sleep(3); t0 = time.time(); r = S.get(url, timeout=120); b = r.content
    return r, b, {'request': {'method': 'GET', 'url': url}, 'response': {'status': r.status_code, 'finalUrl': r.url, 'contentType': r.headers.get('content-type'),
            'contentDisposition': r.headers.get('content-disposition'), 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(), 'elapsedMs': int((time.time()-t0)*1000)}, 'fetchedAt': now()}
for amid in amids:
    url = f'{base}/Archive.aspx?AMID={amid}'
    r, b, rc = get(url)
    open(f'{out}/files/archive-AMID-{amid}.html', 'wb').write(b)
    rec.write(json.dumps({'kind': 'archive_index', 'amid': amid, **rc}) + '\n'); rec.flush()
    items = []
    for h, x in re.findall(r'<a[^>]*href="([^"]*ADID=(\d+)[^"]*)"[^>]*>(.*?)</a>', r.text, re.S) and [(m[1], m[2]) for m in re.findall(r'<a[^>]*href="([^"]*ADID=(\d+)[^"]*)"[^>]*>(.*?)</a>', r.text, re.S)]:
        t = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', x))).strip()
        if t: items.append((h, t))
    print(amid, len(items), 'documents', flush=True)
    for adid, title in items:
        if adid in done: continue
        r2, b2, rc2 = get(f'{base}/Archive.aspx?ADID={adid}')
        cd = r2.headers.get('content-disposition') or ''
        m = re.search(r'filename="?([^";]+)', cd); fn = m.group(1).strip() if m else 'document'
        ext = os.path.splitext(fn)[1] or '.bin'
        path = f'files/ADID-{adid}{ext}'
        if r2.status_code == 200: open(f'{out}/{path}', 'wb').write(b2)
        rec.write(json.dumps({'kind': 'document', 'amid': amid, 'adid': adid, 'title': title, 'filename': fn, 'path': path, **rc2}) + '\n'); rec.flush()
        done.add(adid); print(' ', adid, r2.status_code, len(b2), fn, '|', title, flush=True)
