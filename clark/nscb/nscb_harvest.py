"""NSCB public license-detail harvester (raw + receipts + checkpoints). No transform.
Usage: nscb_harvest.py --input licenses-input.csv [--limit N] [--min-interval 2.0] [--floor 1.25]"""
import requests, re, html, time, json, os, sys, gzip, hashlib, datetime, csv, argparse, random
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
ROOT = os.path.expanduser('~/oracle-runtime/data/artifacts/licenses/clark/nscb')
RAW, CK = ROOT + '/raw', ROOT + '/checkpoints'
B = 'https://app.nvcontractorsboard.com/Clients/NVSCB/Public/ContractorLicenseSearch/'
SEARCH = B + 'ContractorLicenseSearch.aspx'
ap = argparse.ArgumentParser(); ap.add_argument('--input', required=True); ap.add_argument('--limit', type=int, default=0)
ap.add_argument('--min-interval', type=float, default=2.0); ap.add_argument('--floor', type=float, default=1.25)
ap.add_argument('--tag', default='full')
a = ap.parse_args()
os.makedirs(RAW, exist_ok=True); os.makedirs(CK, exist_ok=True)
DONE = CK + '/done.ndjson'
def now(): return datetime.datetime.utcnow().isoformat(timespec='milliseconds') + 'Z'
def log(*x): print(now(), *x, flush=True)

class Limiter:
    def __init__(s, iv, floor): s.iv, s.floor, s.last, s.clean = iv, floor, 0.0, 0
    def wait(s):
        d = s.last + s.iv - time.time()
        if d > 0: time.sleep(d)
        s.last = time.time()
    def ok(s):
        s.clean += 1
        if s.clean % 200 == 0 and s.iv > s.floor:
            s.iv = max(s.floor, round(s.iv - 0.25, 2)); log('limiter: interval ->', s.iv)
    def bad(s, why):
        s.clean = 0; s.iv = min(10.0, s.iv * 2); cool = 600
        log(f'limiter: {why}; interval -> {s.iv}s; cooldown {cool}s'); time.sleep(cool)
L = Limiter(a.min_interval, a.floor)
stats = {'http': 0, 'http_err': 0, 'found': 0, 'not_found': 0, 'error': 0, '429': 0, '5xx': 0}

S = None; H = None
def req(method, url, data=None):
    """One HTTP request (redirects followed manually so each hop is paced and receipted)."""
    ex = []
    while True:
        L.wait(); t0 = time.time()
        r = S.request(method, url, data=data, timeout=90, allow_redirects=False)
        stats['http'] += 1
        body = r.content
        ex.append({'request': {'method': method, 'url': url, 'form': ({k: v for k, v in data.items() if not k.startswith('__')} if data else None)},
                   'response': {'status': r.status_code, 'location': r.headers.get('location'), 'contentType': r.headers.get('content-type'),
                                'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest(), 'elapsedMs': int((time.time() - t0) * 1000)},
                   'fetchedAt': now(), 'bodyText': body.decode('utf-8', 'replace') if r.status_code == 200 else None})
        if r.status_code == 429 or r.status_code >= 500:
            stats['429' if r.status_code == 429 else '5xx'] += 1; stats['http_err'] += 1
            raise RuntimeError(f'HTTP {r.status_code} {url}')
        L.ok()
        if r.status_code in (301, 302, 303) and r.headers.get('location'):
            url = requests.compat.urljoin(url, r.headers['location']); method, data = 'GET', None; continue
        return r, ex

def hid(t): return dict(re.findall(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', t))
def text(t): return re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', t))).strip()
def new_session():
    global S, H
    S = requests.Session(); S.headers['User-Agent'] = UA
    r, ex = req('GET', SEARCH); H = hid(r.text)
    if r.status_code == 403: log('BLOCKER: HTTP 403 from search page; stopping (do not evade)'); sys.exit(4)
    if 'captcha' in r.text.lower() or 'login' in r.url.lower(): log('BLOCKER: captcha/login on search page'); sys.exit(3)
    return ex

def lookup(lic):
    out = {'license_number': lic, 'exchanges': []}
    f = dict(H); f.update({'ctl00$ContentPlaceHolder1$DdlSearchBy': '1', 'ctl00$ContentPlaceHolder1$inputLicenseNumber': lic, 'ctl00$ContentPlaceHolder1$btnSearch': 'Search'})
    r, ex = req('POST', SEARCH, f); out['exchanges'] += ex
    if 'LicenseSearchResults' not in r.url:
        if r.status_code == 403: log('BLOCKER: HTTP 403 on search; stopping (do not evade)'); sys.exit(4)
        if 'Invalid postback' in r.text or r.status_code != 200: raise RuntimeError('search postback rejected')
        out['result'] = 'not_found'; return out
    rows = []
    for rw in re.findall(r'<tr[^>]*>(.*?)</tr>', r.text, re.S):
        cells = [text(c) for c in re.findall(r'<td[^>]*>(.*?)</td>', rw, re.S)]
        tgt = re.search(r"__doPostBack\(&#39;(ctl00\$ContentPlaceHolder1\$dtgResults\$ctl\d+\$btnDetails)&#39;", rw)
        if len(cells) >= 9: rows.append({'cells': cells, 'target': tgt.group(1) if tgt else None})
    out['result_rows'] = [x['cells'] for x in rows]
    exact = [x for x in rows if x['cells'][3].upper() == lic and x['target']]
    if not exact:
        out['result'] = 'no_exact_match'; return out
    f2 = hid(r.text); f2['__EVENTTARGET'] = exact[0]['target']; f2['__EVENTARGUMENT'] = ''
    r3, ex3 = req('POST', r.url, f2); out['exchanges'] += ex3
    if 'Details.aspx' not in r3.url or 'License Number' not in r3.text: raise RuntimeError('detail page not reached: ' + r3.url)
    out['detail_url'] = r3.url
    m = re.search(r'EntID=(\d+)&(?:amp;)?LicNum=(\d+)', r3.url)
    if m: out['ent_id'], out['lic_num_internal'] = m.group(1), m.group(2)
    t = text(re.sub(r'<script.*?</script>|<style.*?</style>', '', r3.text, flags=re.S))
    g = lambda p: (re.search(p, t) or [None, None])[1]
    out['summary'] = {'business_name': g(r'Business Primary Name: (.*?) License Monetary'), 'status': g(r'Status: (\w[\w ]*?) Status Date'),
                      'expiration': g(r'Expiration Date: ([\d/]+)'), 'origin': g(r'Origin Date: ([\d/]+)')}
    out['result'] = 'found'; return out

def main():
    done = set()
    if os.path.exists(DONE):
        for line in open(DONE):
            try:
                d = json.loads(line)
                if d['result'] in ('found', 'not_found', 'no_exact_match'): done.add(d['license_number'])
            except Exception: pass
    todo = []
    with open(a.input) as fh:
        for row in csv.DictReader(fh):
            todo.append((int(row['permit_mentions']), row['license_number']))
    todo.sort(key=lambda x: (-x[0], x[1]))
    todo = [l for _, l in todo if l not in done]
    if a.limit: todo = todo[:a.limit]
    log(f'start tag={a.tag} todo={len(todo)} already_done={len(done)} interval={L.iv}s floor={a.floor}s')
    new_session(); t0 = time.time(); consec = 0
    for i, lic in enumerate(todo, 1):
        try:
            out = lookup(lic); consec = 0
        except Exception as e:
            stats['error'] += 1; consec += 1
            log('error', lic, repr(e)[:200])
            with open(DONE, 'a') as fh: fh.write(json.dumps({'license_number': lic, 'result': 'error', 'error': repr(e)[:300], 'at': now()}) + '\n')
            if consec >= 5: log('5 consecutive errors; stopping (resume later)'); break
            if 'HTTP 429' in repr(e) or 'HTTP 5' in repr(e): L.bad(repr(e)[:80])
            try: new_session()
            except Exception as e2: log('session refresh failed', repr(e2)[:200]); L.bad('session refresh failed')
            continue
        out['harvestedAt'] = now(); out['source'] = 'Nevada State Contractors Board public license search (app.nvcontractorsboard.com)'
        p = f'{RAW}/{lic[-2:]}'; os.makedirs(p, exist_ok=True)
        b = json.dumps(out).encode()
        with gzip.open(f'{p}/{lic}.json.gz', 'wb') as fh: fh.write(b)
        stats[out['result'] if out['result'] in stats else 'not_found'] += 1
        rec = {'license_number': lic, 'result': out['result'], 'detail_url': out.get('detail_url'), 'raw': f'raw/{lic[-2:]}/{lic}.json.gz',
               'receipts': [{k: x[k] for k in ('request', 'response', 'fetchedAt')} for x in out['exchanges']], 'summary': out.get('summary'), 'at': now()}
        with open(DONE, 'a') as fh: fh.write(json.dumps(rec) + '\n')
        if i % 200 == 0: new_session()
        if i % 25 == 0 or i == len(todo):
            el = time.time() - t0; rate = i / el
            log(f'progress {i}/{len(todo)} rate={rate*3600:.0f}/h eta_h={(len(todo)-i)/rate/3600:.1f} stats={json.dumps(stats)} iv={L.iv}')
        if os.statvfs(ROOT).f_bavail * os.statvfs(ROOT).f_frsize < 15e9: log('disk < 15 GB; stopping'); break
    log('end', json.dumps(stats))
main()
