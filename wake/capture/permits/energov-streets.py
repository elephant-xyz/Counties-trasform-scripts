#!/usr/bin/env python3
"""Wake County EnerGov Self Service (tenant 'Wake County Permits'): permits by STREET for properties still without permits
(energov/streets.json, built from the county address keys; Apex, Fuquay-Varina and Wake Forest excluded until their eSuite
harvests finish). Global search (SearchModule=1 All, FilterModule=2 Permits, ExactMatch), keyword = street name, pages of
1,000 up to the portal's 10,000-result window. Each worker: 1 request / 2 s; all workers stop on HTTP 403/429, CAPTCHA,
login or repeated 5xx. Resumable: streets-done.ndjson; rows appended to permits.ndjson (one line per result, with street).
Usage: energov-streets.py <out-dir> --workers N [--limit K]   (--limit: only the first K streets, for the load test)
"""
import json, sys, time, copy, threading, queue, importlib.util, statistics
from pathlib import Path
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('eg', HERE / 'energov-client.py'); eg = importlib.util.module_from_spec(spec); spec.loader.exec_module(eg)
out = Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
W = int(sys.argv[sys.argv.index('--workers') + 1]); GAP = float(sys.argv[sys.argv.index('--gap') + 1]) if '--gap' in sys.argv else 2.0; LIMIT = int(sys.argv[sys.argv.index('--limit') + 1]) if '--limit' in sys.argv else None
streets = json.load(open(HERE.parent / 'energov/streets.json'))
done = set()
if (out / 'streets-done.ndjson').exists():
    for l in open(out / 'streets-done.ndjson'): done.add(json.loads(l)['street'])
bd = HERE.parent / 'energov/browser-run/streets-done-browser.txt'  # streets the browser session finished
if bd.exists(): done |= {x.strip() for x in open(bd) if x.strip()}
todo = [s for s in streets if s not in done][:LIMIT] if LIMIT else [s for s in streets if s not in done]
crit = json.load(open(HERE.parent / 'energov/probe/criteria.json'))['Result']
q = queue.Queue(); [q.put(s) for s in todo]
lock = threading.Lock(); stop = threading.Event(); lat = []; errs = []; stats = {'streets': 0, 'rows': 0, 'over_window': 0, 'requests': 0}
fd = open(out / 'streets-done.ndjson', 'a'); fp = open(out / 'permits.ndjson', 'a')


def body(kw, pn):
    b = copy.deepcopy(crit); b.update({'Keyword': kw, 'ExactMatch': True, 'SearchModule': 1, 'FilterModule': 2, 'PageNumber': pn, 'PageSize': 1000, 'SortBy': None, 'SortAscending': False})
    b['PermitCriteria'].update({'PageNumber': pn, 'PageSize': 1000}); return b


def worker(i):
    c = eg.Client(out / f'w{i:02d}', gap=GAP); fails = 0
    while not stop.is_set():
        try: st = q.get_nowait()
        except queue.Empty: return
        rows, found, pn = [], None, 1
        try:
            while True:
                t = time.time(); d = c.call('/api/energov/search/search', body(st, pn)); dt = time.time() - t
                r = d.get('Result') or {}; e = r.get('EntityResults') or []; found = r.get('PermitsFound') or 0
                with lock: lat.append(dt); stats['requests'] += 1
                rows += e
                if len(rows) >= min(found, 10000) or not e: break
                pn += 1
            fails = 0
        except eg.Stop as ex:
            msg = str(ex)
            if msg.startswith('HTTP 5') and fails < 2: fails += 1; q.put(st); time.sleep(30); continue
            with lock: errs.append(msg); stop.set(); return
        with lock:
            for x in rows: fp.write(json.dumps({'street': st, **x}) + '\n')
            fd.write(json.dumps({'street': st, 'found': found, 'rows': len(rows), 'over_window': found > 10000}) + '\n'); fp.flush(); fd.flush()
            stats['streets'] += 1; stats['rows'] += len(rows); stats['over_window'] += found > 10000


t0 = time.time(); th = [threading.Thread(target=worker, args=(i,)) for i in range(W)]; [x.start() for x in th]
while any(x.is_alive() for x in th):
    time.sleep(60)
    with lock: print(json.dumps({**stats, 'elapsed_s': round(time.time() - t0), 'p50_s': round(statistics.median(lat), 2) if lat else None, 'errors': errs[-1:]}), flush=True)
[x.join() for x in th]
summ = {**stats, 'workers': W, 'elapsed_s': round(time.time() - t0), 'req_per_min': round(stats['requests'] / max(1, (time.time() - t0) / 60), 1),
        'p50_s': round(statistics.median(lat), 2) if lat else None, 'p90_s': round(sorted(lat)[int(len(lat) * 0.9)], 2) if lat else None, 'errors': errs, 'stopped': stop.is_set(),
        'streets_remaining': len(streets) - len(done) - stats['streets']}
print(json.dumps(summ), flush=True); json.dump(summ, open(out / f'run-{int(t0)}.json', 'w'), indent=1)
