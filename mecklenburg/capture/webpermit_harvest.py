#!/usr/bin/env python3
# Resumable harvest of the legacy issuer portal's permit listings by permit-number prefix (letter + 5 digits = 100
# numbers per request). Raw page kept gzip with url, form value, time, status, bytes, sha256; rows parsed to ndjson.
# Stops (and says so) on a refusal, throttle, server error or challenge page; nothing is retried in a loop.
# Usage: webpermit_harvest.py [--letters EMPB] [--hi 48500] [--lo 32000] [--workers 3]
import sys, os, re, json, gzip, time, html, hashlib, threading
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import webpermit as wp
W = os.environ['MECKLENBURG_WORK_DIR']; OUT = os.path.join(W, 'capture', 'webpermit-listing'); os.makedirs(os.path.join(OUT, 'pages'), exist_ok=True)
def opt(k, d): return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d
LETTERS = opt('--letters', 'EMPB'); HI = int(opt('--hi', 48500)); LO = int(opt('--lo', 32000)); WORKERS = int(opt('--workers', 3))
man = os.path.join(OUT, 'manifest.ndjson'); done = set()
if os.path.exists(man):
    for l in open(man):
        if l.strip(): done.add(json.loads(l)['prefix'])
todo = [f'{L}{n:05d}' for n in range(HI, LO - 1, -1) for L in LETTERS if f'{L}{n:05d}' not in done]
lock = threading.Lock(); stop = threading.Event(); it = iter(todo); st = {'ok': 0, 'rows': 0, 'empty': 0}; t0 = time.time()
def cells(row): return [re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', c))).strip() for c in re.findall(r'<td[^>]*>(.*?)</td>', row, flags=re.S)]
def parse(page):
    rows = []
    for r in re.findall(r'<tr[^>]*>(.*?)</tr>', page, flags=re.S):
        cs = cells(r); num = next((x for x in cs if re.fullmatch(r'[A-Z]\d{7}', x)), None); ob = re.search(r'PossePresentation=(\w+?Permit\w*)&(?:amp;)?PosseObjectId=(\d+)', r)
        if num and ob: i = cs.index(num); rows.append({'permit': num, 'issue': cs[i + 1] if i + 1 < len(cs) else None, 'address': cs[i + 2] if i + 2 < len(cs) else None, 'kind': ob.group(1), 'object_id': ob.group(2)})
    return rows
def split(c, v):
    """A block whose listing fails with a database error: ten-number blocks, then exact numbers; unreadable exact numbers are recorded."""
    rows = []
    for d in '0123456789':
        time.sleep(0.3); status, page = c.search('SearchByPermit', ExternalFileNum=v + d)
        if 'ORA-' not in page:
            if not ('No permits were found' in page or ('Issue Date' in page and 'Permit #' in page) or parse(page) or 'Permit Status' in page): raise wp.Stop('unexpected page for ' + v + d)
            rows += parse(page) or single(page, v + d); continue
        for e in '0123456789':
            time.sleep(0.3); status, page = c.search('SearchByPermit', ExternalFileNum=v + d + e)
            if 'ORA-' in page:
                with lock: open(os.path.join(OUT, 'failed-prefixes.ndjson'), 'a').write(json.dumps({'permit_number': v + d + e, 'error': (re.search(r'ORA-\d+[^<]{0,160}', page) or [''])[0] if re.search(r'ORA-\d+', page) else 'ORA error', 'time': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}) + '\n')
            elif not ('No permits were found' in page or parse(page) or 'Permit Status' in page or ('Issue Date' in page and 'Permit #' in page)): raise wp.Stop('unexpected page for ' + v + d + e)
            else: rows += parse(page) or single(page, v + d + e)
    return rows
def single(page, v):
    """An exact number can open the permit page itself instead of a one-row list: take what that page prints."""
    x = wp.text(page); m = re.search(r'Permit Status', x)
    if not m: return []
    num = re.search(r'\b(' + v[0] + r'\d{7})\b', x); iss = re.search(r'Issue Date (\d{2})/(\d{2})/(\d{4})', x); ad = re.search(r'Property Address (.*?) Parcel #', x); pc = re.search(r'Parcel # (\S+)', x)
    if not num: return []
    mon = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
    return [{'permit': num.group(1), 'issue': f"{mon[int(iss.group(1)) - 1]} {int(iss.group(2))}, {iss.group(3)}" if iss else None, 'address': None, 'address_from_permit_page': ad.group(1).strip() if ad else None, 'parcel_printed': pc.group(1) if pc else None, 'kind': 'PermitPage', 'object_id': None}]
def log(o): print(json.dumps({'t': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), **o}), flush=True)
def worker():
    c = wp.Client(); n = 0
    while not stop.is_set():
        with lock: v = next(it, None)
        if v is None: return
        try:
            if n and n % 400 == 0: c = wp.Client()   # fresh session now and then
            status, page = c.search('SearchByPermit', ExternalFileNum=v); n += 1
            found = 'Issue Date' in page and 'Permit #' in page; none = 'No permits were found' in page
            if not (found or none) and 'ORA-' not in page:
                # not a refusal (those raise in the client): keep the page, wait, try once more on a fresh session, then stop
                gzip.open(os.path.join(OUT, 'unexpected-' + v + '.html.gz'), 'wb').write(page.encode()); log({'unexpected_page': v, 'bytes': len(page), 'retry_in_s': 30})
                time.sleep(30); c = wp.Client(); status, page = c.search('SearchByPermit', ExternalFileNum=v)
                found = 'Issue Date' in page and 'Permit #' in page; none = 'No permits were found' in page
                if not (found or none) and 'ORA-' not in page: raise wp.Stop('unexpected page twice (no result grid and no "no permits" message)')
        except Exception as e:
            stop.set(); log({'STOPPED': True, 'prefix': v, 'reason': str(e)[:300]}); return
        rows = parse(page)
        if 'ORA-' in page and not rows:
            # the portal's own query fails for this block (database error on one record): read it in smaller blocks
            gzip.open(os.path.join(OUT, 'unexpected-' + v + '.html.gz'), 'wb').write(page.encode()); log({'data_error': v, 'error': (re.search(r'ORA-\d+[^<]{0,120}', page) or [''])[0] if True else ''})
            try: rows = split(c, v)
            except Exception as e:
                stop.set(); log({'STOPPED': True, 'prefix': v, 'reason': 'while splitting: ' + str(e)[:300]}); return
        raw = page.encode(); 
        with lock:
            gzip.open(os.path.join(OUT, 'pages', v + '.html.gz'), 'wb').write(raw)
            open(man, 'a').write(json.dumps({'prefix': v, 'url': wp.BASE + 'Default.aspx?PossePresentation=SearchByPermit', 'method': 'POST', 'form': {'ExternalFileNum': v}, 'time': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'status': status, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest(), 'rows': len(rows)}) + '\n')
            if rows: open(os.path.join(OUT, 'rows.ndjson'), 'a').write(''.join(json.dumps({**r, 'prefix': v}) + '\n' for r in rows))
            st['ok'] += 1; st['rows'] += len(rows); st['empty'] += 0 if rows else 1
            if st['ok'] % 300 == 0: el = time.time() - t0; log({**st, 'left': len(todo) - st['ok'], 'req_per_s': round(st['ok'] / el, 2), 'eta_h': round((len(todo) - st['ok']) / (st['ok'] / el) / 3600, 1), 'last': v})
        time.sleep(0.15)
log({'start': True, 'todo': len(todo), 'already': len(done), 'letters': LETTERS, 'range': [HI, LO], 'workers': WORKERS})
ts = [threading.Thread(target=worker) for _ in range(WORKERS)]; [t.start() for t in ts]; [t.join() for t in ts]
log({'DONE': not stop.is_set(), **st, 'seconds': round(time.time() - t0)})
