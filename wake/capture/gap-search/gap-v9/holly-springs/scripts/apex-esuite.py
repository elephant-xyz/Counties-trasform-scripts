#!/usr/bin/env python3
"""[Holly Springs copy 2026-11-28: rows keyed by (number, type, detail_id, address) because Holly Springs reuses
the same permit number across permit types/modules; the Apex original keyed rows by number only.]
Town of Apex eSuite Public Search client for the PILOT (no login, robots.txt 404).
- GET https://secure.apexnc.org/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx?permitNumber=..&permitType=..&serviceAddress=
- 1 request per 2 s; normal browser UA; stops (exit 3) on HTTP 403/429, a CAPTCHA, or a login page.
- Never opens ContractorPermitDetails pages. Saves every response (gz) and a receipt line (url, time, status, bytes, sha256).
Library use: from apex_esuite import Client; c.search(prefix, type_id, page=1) -> {'found': N, 'rows': [...], 'pages': k}
"""
import gzip, hashlib, html, http.cookiejar, json, re, sys, time, urllib.parse, urllib.request
from pathlib import Path

BASE = 'https://secure.apexnc.org/eSuite.Permits/AdvancedSearchPage/AdvancedSearch.aspx'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'


class Stop(Exception):
    pass


class Client:
    def __init__(self, out: Path, gap=2.0, base=BASE):
        self.base = base; self.out = out; (out / 'pages').mkdir(parents=True, exist_ok=True)
        self.gap = gap; self.last = 0.0
        self.n = sum(1 for _ in open(out / 'receipts.ndjson')) if (out / 'receipts.ndjson').exists() else 0
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.rec = open(out / 'receipts.ndjson', 'a')

    def get(self, url, data=None):
        if 'ContractorPermitDetails' in url: raise Stop('refusing a ContractorPermitDetails page (login)')
        wait = self.last + self.gap - time.time()
        if wait > 0: time.sleep(wait)
        req = urllib.request.Request(url, data=data, headers={'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9'})
        t = time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())
        for attempt in range(4):  # a dropped connection (reset/timeout, no HTTP status) is retried 3 times after 60 s, then Stop
            try:
                r = self.op.open(req, timeout=60); body = r.read(); code = r.status; final = r.geturl(); break
            except urllib.error.HTTPError as e:
                body = e.read(); code = e.code; final = url
                if code >= 500 and attempt < 2:  # a server error is retried twice after 60 s (403/429 still stop at once)
                    self.rec.write(json.dumps({'n': self.n, 'url': url, 'fetched_at': t, 'server_error': code, 'attempt': attempt + 1}) + '\n'); self.rec.flush()
                    time.sleep(60); continue
                break
            except (urllib.error.URLError, ConnectionError, TimeoutError) as e:
                self.rec.write(json.dumps({'n': self.n, 'url': url, 'fetched_at': t, 'network_error': str(e)[:200], 'attempt': attempt + 1}) + '\n'); self.rec.flush()
                if attempt == 3: raise Stop(f'network error 4 times on {url}: {e}')
                time.sleep(60)
        self.last = time.time(); self.n += 1
        sha = hashlib.sha256(body).hexdigest()
        (self.out / 'pages' / f'{self.n:05d}.html.gz').write_bytes(gzip.compress(body))
        self.rec.write(json.dumps({'n': self.n, 'url': url, 'method': 'POST' if data else 'GET', 'final_url': final, 'fetched_at': t, 'status': code, 'bytes': len(body), 'sha256': sha}) + '\n'); self.rec.flush()
        s = body.decode('utf-8', 'replace')
        if code in (403, 429): raise Stop(f'HTTP {code} on {url}')
        if re.search(r'(?i)captcha|g-recaptcha|cf-turnstile|hcaptcha', s): raise Stop(f'CAPTCHA on {url}')
        if re.search(r'(?i)type="password"', s) or 'login' in final.lower(): raise Stop(f'login page on {url}')
        if code != 200: raise Stop(f'HTTP {code} on {url}')
        return s

    def url(self, prefix, type_id):
        return self.base + '?' + urllib.parse.urlencode({'permitNumber': prefix, 'permitType': type_id, 'serviceAddress': ''})

    @staticmethod
    def parse(s):
        m = re.search(r'Permits\s+found\s*:?\s*(?:<[^>]*>\s*)*([\d,]+)', s, re.I)
        found = int(m.group(1).replace(',', '')) if m else None
        rows = []
        tab = re.search(r'<table class="table-data">(.*?)</table>', s, re.S)
        if tab:
            for tr in re.findall(r'<tr class="(?:even|odd)">(.*?)</tr>', tab.group(1), re.S):
                tds = re.findall(r'<td>(.*?)</td>', tr, re.S)
                if len(tds) < 4: continue
                txt = lambda x: ' '.join(html.unescape(re.sub(r'<[^>]+>', ' ', x)).split())
                divs = [txt(d) for d in re.findall(r'<div style="visibility:visible">(.*?)</div>', tds[0], re.S)]
                did = re.search(r'ContractorPermitDetails\.aspx\?id=(\d+)', tds[0])
                rows.append({'type': divs[0] if divs else None, 'number': divs[1] if len(divs) > 1 else None, 'detail_id': did.group(1) if did else None,
                             'status': txt(tds[2]), 'address': txt(tds[3])})
        pages = sorted({int(p) for p in re.findall(r"Page\$(\d+)", s)})
        return {'found': found, 'rows': rows, 'pages': pages}

    @staticmethod
    def form(s):
        f = {}
        for m in re.finditer(r'<input[^>]*>', s):
            t = m.group(0); n = re.search(r'name="([^"]+)"', t); v = re.search(r'value="([^"]*)"', t)
            if n and 'type="submit"' not in t and 'type="image"' not in t: f[html.unescape(n.group(1))] = html.unescape(v.group(1)) if v else ''
        for m in re.finditer(r'<select name="([^"]+)"[^>]*>(.*?)</select>', s, re.S):
            sel = re.search(r'<option selected="selected" value="([^"]*)"', m.group(2)); f[html.unescape(m.group(1))] = sel.group(1) if sel else ''
        return f

    def search(self, prefix, type_id):
        """All rows of one slice: GET the search; if more rows than shown, one postback for 50 rows per page; then follow the
        numbered page links (Fuquay-Varina caps at 100 = 2 pages of 50). Rows are deduped by number within the slice."""
        u = self.url(prefix, type_id); s = self.get(u); r = self.parse(s); n = 1
        rk = lambda x: (x['number'], x['type'], x['detail_id'], x['address'])
        rows = {rk(x): x for x in r['rows']}
        if r['found'] and len(rows) < r['found']:
            f = self.form(s); f['__EVENTTARGET'] = 'ctl00$ctl00$Content$DefaultContent$ddlNoOFRows'; f['__EVENTARGUMENT'] = ''
            f['ctl00$ctl00$Content$DefaultContent$ddlNoOFRows'] = '50'
            s = self.get(u, urllib.parse.urlencode(f).encode()); n += 1
            for x in self.parse(s)['rows']: rows[rk(x)] = x
            done = {1}
            while len(rows) < r['found']:
                links = {int(pg): tg for tg, pg in re.findall(r'WebForm_PostBackOptions\(&quot;([^&]+)&quot;,(?:&#32;|\s)*&quot;&quot;,(?:&#32;|\s)*false,(?:&#32;|\s)*&quot;&quot;,(?:&#32;|\s)*&quot;AdvancedSearch\.aspx\?page=(\d+)&quot;', s)}
                nxt = [pg for pg in sorted(links) if pg not in done]
                if not nxt: break
                pg = nxt[0]; f = self.form(s); f['__EVENTTARGET'] = links[pg]; f['__EVENTARGUMENT'] = ''
                s = self.get(self.base.rsplit('/', 1)[0] + f'/AdvancedSearch.aspx?page={pg}', urllib.parse.urlencode(f).encode()); n += 1; done.add(pg)
                before = len(rows)
                for x in self.parse(s)['rows']: rows[rk(x)] = x
                if len(rows) == before: break
        return {'found': r['found'], 'rows': list(rows.values()), 'requests': n, 'url': u}

if __name__ == '__main__':
    out = Path(sys.argv[1]); c = Client(out, base=sys.argv[4] if len(sys.argv) > 4 else BASE)
    try:
        r = c.search(sys.argv[2], sys.argv[3])
        print(json.dumps({k: r[k] for k in ('found', 'requests')}), len(r['rows']), 'rows')
        for x in r['rows'][:3] + r['rows'][-2:]: print(' ', x)
    except Stop as e:
        print('STOP:', e); sys.exit(3)
