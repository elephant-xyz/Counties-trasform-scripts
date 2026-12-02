#!/usr/bin/env python3
"""Wake County EnerGov Self Service (tenant RaleighNCProd, 'Raleigh Permit and Development Portal') search client. PROBE/PILOT use.
robots.txt 404; public search, no login. Rate: one request per `gap` seconds per client; stops (raises Stop) on HTTP 403/429,
a CAPTCHA or a login page. Every response is saved (gz) with a receipt (url, body, time, status, sha256).
Search: POST /apps/selfservice/api/energov/search/search with the site's own criteria model (GET .../search/criteria),
SearchModule=FilterModule=2 (permits), Keyword, PageNumber, PageSize.
Usage (probe): energov-client.py <out-dir> <keyword> [pages=1] [page-size=100]
"""
import gzip, hashlib, json, re, sys, time, urllib.request, urllib.error, copy
from pathlib import Path

ROOT = 'https://raleighnc-energovpub.tylerhost.net/apps/selfservice'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
HDR = {'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Content-Type': 'application/json;charset=UTF-8', 'tenantId': '1',
       'tenantName': 'RaleighNCProd', 'Tyler-TenantUrl': 'RaleighNCProd', 'Tyler-Tenant-Culture': 'en-US',
       'Origin': 'https://raleighnc-energovpub.tylerhost.net', 'Referer': ROOT + '/'}


class Stop(Exception):
    pass


class Client:
    def __init__(self, out: Path, gap=2.0):
        self.out = out; (out / 'pages').mkdir(parents=True, exist_ok=True); self.gap = gap; self.last = 0.0
        self.n = sum(1 for _ in open(out / 'receipts.ndjson')) if (out / 'receipts.ndjson').exists() else 0
        self.rec = open(out / 'receipts.ndjson', 'a'); self.criteria = None

    def call(self, path, body=None):
        wait = self.last + self.gap - time.time()
        if wait > 0: time.sleep(wait)
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(ROOT + path, data=data, headers=HDR, method='POST' if data else 'GET')
        t = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
        try:
            r = urllib.request.urlopen(req, timeout=90); b = r.read(); code = r.status
        except urllib.error.HTTPError as e:
            b = e.read(); code = e.code
        self.last = time.time(); self.n += 1
        (self.out / 'pages' / f'{self.n:06d}.json.gz').write_bytes(gzip.compress(b))
        self.rec.write(json.dumps({'n': self.n, 'path': path, 'body': body if body and len(json.dumps(body)) < 400 else ({'Keyword': body.get('Keyword'), 'PageNumber': body.get('PageNumber')} if body else None),
                                   'fetched_at': t, 'status': code, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()}) + '\n'); self.rec.flush()
        s = b[:4000].decode('utf-8', 'replace')
        if code in (403, 429): raise Stop(f'HTTP {code} {path}')
        if re.search(r'(?i)captcha|cf-chl|turnstile', s): raise Stop(f'CAPTCHA {path}')
        if code != 200: raise Stop(f'HTTP {code} {path}: {s[:200]}')
        return json.loads(b)

    def search(self, keyword, page=1, size=100, exact=False):
        if self.criteria is None: self.criteria = self.call('/api/energov/search/criteria')['Result']
        c = copy.deepcopy(self.criteria)
        c.update({'Keyword': keyword, 'ExactMatch': exact, 'SearchModule': 2, 'FilterModule': 2, 'PageNumber': page, 'PageSize': size, 'SortBy': 'relevance', 'SortAscending': False})
        c['PermitCriteria'].update({'PageNumber': page, 'PageSize': size, 'SortBy': 'relevance', 'SortAscending': False})
        return self.call('/api/energov/search/search', c)


if __name__ == '__main__':
    out = Path(sys.argv[1]); kw = sys.argv[2]; pages = int(sys.argv[3]) if len(sys.argv) > 3 else 1; size = int(sys.argv[4]) if len(sys.argv) > 4 else 100
    c = Client(out)
    try:
        for p in range(1, pages + 1):
            d = c.search(kw, p, size); r = d.get('Result') or {}
            ents = r.get('EntityResults') or []
            print(json.dumps({'page': p, 'Success': d.get('Success'), 'TotalPages': r.get('TotalPages'), 'PermitsFound': r.get('PermitsFound'), 'TotalFound': r.get('TotalFound'), 'rows': len(ents)}))
            for e in ents[:3]: print('  ', json.dumps({k: e.get(k) for k in ('CaseNumber', 'CaseType', 'CaseWorkclass', 'CaseStatus', 'ApplyDate', 'IssueDate', 'FinalDate', 'MainParcel', 'Address', 'CaseId')})[:400])
            if p == 1: print('  keys:', sorted(ents[0].keys()) if ents else None)
    except Stop as e:
        print('STOP:', e); sys.exit(3)
