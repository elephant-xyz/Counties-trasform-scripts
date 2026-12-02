#!/usr/bin/env python3
"""City of Houston 'Online Sold Permit Search' (https://cohtora.houstontx.gov/approot/soldpermits/online_permit.htm,
linked from https://www.houstonpermittingcenter.org/sold-permits-search as 'Search the last 3 years'): every permit the
city sold (building, electrical, plumbing, mechanical, demolition, signs, fire ...) in a rolling 3-year window.
For each (ZIP, calendar month) it runs the page's own search (online_per_se.fex, search by Zip Code, Date From/To)
and then the report's own 'Export > Comma' menu action (AR_CFUNC=EXPORT on the session's cache), one request at a
time, >= --delay s apart. No login, no CAPTCHA; cohtora.houstontx.gov has no robots.txt (404).
Writes <out>/raw/<zip>/<yyyymm>.csv (+ .receipt.json for both requests), <out>/raw/<zip>/<yyyymm>.report.html.gz,
<out>/manifest.ndjson (one line per query: rows exported vs the report's record count). Resumable.
Usage: fetch-houston-soldpermits.py <out-dir> <zips.txt> <first yyyymm> <last yyyymm> [--delay 1.2] [--free-gb-stop 75]"""
import sys, os, time, json, gzip, hashlib, re, datetime, calendar, shutil, http.cookiejar, urllib.request, urllib.parse, urllib.error
UA = 'county-permit-research/1.0 (public-records research; one request at a time)'
out, zf, m0, m1 = sys.argv[1:5]
opt = lambda k, d: float(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
DELAY, FREE = opt('--delay', 1.2), opt('--free-gb-stop', 75)
BASE = 'https://cohtora.houstontx.gov/ibi_apps/WFServlet'
zips = [l.split()[0] for l in open(zf) if re.match(r'^\d{5}\b', l.strip())]
months = []; y, m = int(m0[:4]), int(m0[4:])
while (y, m) <= (int(m1[:4]), int(m1[4:])):
    months.append((y, m)); y, m = (y + 1, 1) if m == 12 else (y, m + 1)
cj = http.cookiejar.CookieJar(); op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
last = [0.0]
def req(url, data=None):
    for a in range(5):
        w = DELAY - (time.time() - last[0])
        if w > 0: time.sleep(w)
        st, body, ct = None, b'', None
        try:
            r = op.open(urllib.request.Request(url, data=data, headers={'User-Agent': UA}), timeout=600)
            st, body, ct = r.status, r.read(), r.headers.get('Content-Type')
        except urllib.error.HTTPError as e: st, body, ct = e.code, e.read(), e.headers.get('Content-Type')
        except Exception as e: st = str(e)
        last[0] = time.time()
        if st == 200: return st, body, ct
        if st in (403, 429): print('STOP: status', st, url, flush=True); sys.exit(2)
        time.sleep(15 * 2 ** a)
    return st, body, ct
def receipt(url, st, body, ct, method='GET', form=None):
    return {'url': url, 'method': method, 'form': form, 'fetched_at': datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'http_status': st, 'content_type': ct, 'bytes': len(body), 'sha256': hashlib.sha256(body).hexdigest(), 'user_agent': UA}
man = open(os.path.join(out, 'manifest.ndjson'), 'a')
COLS = "F01 AS 'PROJECT_NO' F02 AS 'PERMIT_DESC' F03 AS 'OWNER_OCCUPANT' F04 AS 'Address' F05 AS 'PROJECT_DESC' F06 AS 'CURRENT_VALUATION' F07 AS 'PERMIT_TYPE'"
for (y, m) in months:  # oldest month first: the window rolls forward daily
    bdt = f'{y}{m:02d}01'; edt = f'{y}{m:02d}{calendar.monthrange(y, m)[1]:02d}'
    for z in zips:
        d = os.path.join(out, 'raw', z); os.makedirs(d, exist_ok=True); stem = os.path.join(d, f'{y}{m:02d}')
        if os.path.exists(stem + '.csv.receipt.json'): continue
        if shutil.disk_usage(out).free / 2**30 < FREE: print('STOP: free disk below', FREE, flush=True); sys.exit(3)
        q = {'IBIF_ex': 'online_per_se', 'IBIAPP_app': 'soldpermits', 'SELTD': 'ZC', 'SRH': z, 'BDT': bdt, 'EDT': edt, 'VALMN': '', 'VALMX': '', 'PTYPE': 'FOC_NONE'}
        u1 = BASE + '?' + urllib.parse.urlencode(q)
        cj.clear()  # fresh session per query: the export reads the session's first cache file
        st, body, ct = req(u1)
        html = body.decode('latin1', 'replace')
        n = re.findall(r'NUMBER OF RECORDS IN TABLE=\s*(\d+)', html); n = int(n[-1]) if n else None
        with gzip.open(stem + '.report.html.gz', 'wb') as g: g.write(body)
        json.dump(receipt(u1, st, body, ct), open(stem + '.report.receipt.json', 'w'), indent=1)
        rows = 0; st2 = None
        if st == 200 and n:
            form = {'IBIF_webapp': '/ibi_apps', 'IBIC_server': 'EDASERVE', 'IBIWF_msgviewer': 'OFF', 'IBIAPP_app': 'soldpermits', 'IBIF_ex': 'c1che',
                    'AR_CFUNC': 'EXPORT', 'IBIF_wfdescribe': 'OFF', 'AR_CFORMAT': 'COMMA', 'AR_WCOND': '', 'AR_SORDER': '', 'AR_CACHEMAS': 'REPS_PAID_PERMITS_MV',
                    'AR_CACHEMODE': '0', 'AR_CACHEFMT': 'BINARY', 'AR_CACHEFEX': 'c1che', 'AR_COLS': COLS, 'AR_COUNTCOL': 'F07', 'AR_RAND': str(int(time.time()*1000) % 100000)}
            st2, b2, ct2 = req(BASE, urllib.parse.urlencode(form).encode())
            open(stem + '.csv', 'wb').write(b2 if st2 == 200 else b'')
            rows = b2.count(b'\n') if st2 == 200 else 0
            json.dump(receipt(BASE, st2, b2, ct2, 'POST', form), open(stem + '.csv.receipt.json', 'w'), indent=1)
        else:
            open(stem + '.csv', 'wb').write(b'')
            json.dump({'note': 'no export: report status/count', 'report_status': st, 'records': n}, open(stem + '.csv.receipt.json', 'w'))
        rec = {'zip': z, 'from': bdt, 'to': edt, 'report_status': st, 'records': n, 'export_status': st2, 'rows': rows, 'ok': (n or 0) == rows}
        man.write(json.dumps(rec) + '\n'); man.flush(); print(json.dumps(rec), flush=True)
