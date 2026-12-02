#!/usr/bin/env python3
"""v13 (D41, user 2026-11-29): Raleigh city portal, keyword seeds 1000-9999 (older permit numbers whose words start 1-9;
the 0000-0999 run reached 1,464,995 of 1,670,061). Same client, pacing, stop rules. Output: energov-raleigh/full-run-v13.
Usage: energov-full-raleigh-v13.py legacy [--seeds 1000-9999] [--gap 30]
Original docstring: Full county-portal permit pull by permit-number slices (user request 2026-11-28; runs here while EC2 run 2 runs, at a
combined load ~12 req/min, below the ~40/min refusal level).
Probe: empty keyword = 523,118 permits, but only a 10,000-result window; date filters are ignored; the keyword is a
CONTAINS match ('2024' -> 24,372). So slice by keyword tokens and split any token whose count is over the window.
Tokens:
  phase new   : '-NNN'  (new-format numbers TYPE-NNNNNN-YYYY share one sequence; '-087' = sequences 087000-087999)
  phase legacy: letter + 3 digits ('M030', 'D012', ...), and 4-digit tokens for all-digit legacy numbers
A token with PermitsFound > 9,800 is split into 10 children (token + digit). Pages of 1,000. Resumable (tokens-done.ndjson).
Stops on any non-200 (incl. 401 refusal), CAPTCHA or login; two 5xx retries per page.
Usage: energov-full.py <phase new|legacy> [--gap 30] [--max-requests N]
"""
import json, sys, time, copy, importlib.util
from pathlib import Path
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('eg', HERE / 'energov-client-raleigh.py'); eg = importlib.util.module_from_spec(spec); spec.loader.exec_module(eg)
PH = sys.argv[1]; GAP = float(sys.argv[sys.argv.index('--gap') + 1]) if '--gap' in sys.argv else 30.0
MAXR = int(sys.argv[sys.argv.index('--max-requests') + 1]) if '--max-requests' in sys.argv else 10 ** 9
out = HERE.parent / 'energov-raleigh/full-run-v13'; out.mkdir(parents=True, exist_ok=True)
crit = json.load(open(HERE.parent / 'energov-raleigh/probe/criteria.json'))['Result']
WINDOW = 9800
# Probe 2 (12:50 UTC): the keyword is a word-PREFIX match; hyphens split words, so '0874' = new-format sequences 0874xx
# (TR-087472-2022) + 7-digit legacy 0874xxx; 'D012' = D012xxx; 'M0551' = M0551xx. Ranges from the permits we hold.
RANGES = {}
SR = sys.argv[sys.argv.index('--seeds') + 1] if '--seeds' in sys.argv else '1000-9999'; _a, _b = map(int, SR.split('-'))
seeds = [f'{i:04d}' for i in range(_a, _b + 1)]  # Raleigh: TYPE-NNNNNN-YYYY, word-prefix match on the 6-digit sequence
done = {}
if (out / 'tokens-done.ndjson').exists():
    for l in open(out / 'tokens-done.ndjson'): d = json.loads(l); done[d['token']] = d
todo = [t for t in seeds if t not in done]
fd = open(out / 'tokens-done.ndjson', 'a'); fp = open(out / 'permits.ndjson', 'a')
c = eg.Client(out / 'client', gap=GAP); nreq = 0; refusals = 0; FAST_AT = '00:00'  # Raleigh: single client, full paced speed from the start


def body(kw, pn):
    b = copy.deepcopy(crit); b.update({'Keyword': kw, 'ExactMatch': False, 'SearchModule': 1, 'FilterModule': 2, 'PageNumber': pn, 'PageSize': 1000, 'SortBy': None, 'SortAscending': False})
    b['PermitCriteria'].update({'PageNumber': pn, 'PageSize': 1000}); return b


def get(kw, pn):
    global nreq, refusals
    fast = True
    c.gap = 6.0 if fast else GAP
    if fast and nreq and nreq % 300 == 0: print('rest 20 min', time.strftime('%H:%M:%S'), flush=True); time.sleep(1200)
    a = 0
    while True:
        try: nreq += 1; r = c.call('/api/energov/search/search', body(kw, pn)); refusals = 0; return r
        except eg.Stop as ex:
            m = str(ex)
            if m.startswith('HTTP 5') and a < 2: a += 1; time.sleep(60); continue
            if m.startswith('HTTP 401') and refusals < 2: refusals += 1; print('refused; wait 60 min', time.strftime('%H:%M:%S'), flush=True); time.sleep(3600); continue
            raise


try:
    while todo:
        if nreq >= MAXR: print('max requests reached'); break
        tok = todo.pop(0)
        if tok in done: continue
        d = get(tok, 1); r = d.get('Result') or {}; found = r.get('PermitsFound') or 0; rows = list(r.get('EntityResults') or [])
        if found > WINDOW:
            kids = [tok + str(k) for k in range(10)]; todo = kids + todo
            rec = {'token': tok, 'found': found, 'split': True}; fd.write(json.dumps(rec) + '\n'); fd.flush(); done[tok] = rec; continue
        pn = 1
        while len(rows) < found and (r.get('EntityResults') or []):
            pn += 1; d = get(tok, pn); r = d.get('Result') or {}; rows += r.get('EntityResults') or []
        for x in rows: fp.write(json.dumps({'token': tok, **x}) + '\n')
        fp.flush(); rec = {'token': tok, 'found': found, 'rows': len(rows), 'pages': pn, 'time': time.strftime('%H:%M:%S')}
        fd.write(json.dumps(rec) + '\n'); fd.flush(); done[tok] = rec
        print(json.dumps(rec), flush=True)
except eg.Stop as ex:
    print('STOP', ex, time.strftime('%H:%M:%S'), flush=True)
print('requests', nreq, 'tokens left', len(todo), flush=True)
