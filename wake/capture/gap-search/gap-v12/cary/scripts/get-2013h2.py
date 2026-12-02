#!/usr/bin/env python3
import os
"""Fetch archived Cary Jul-Dec 2013 SF / MF / Res Add&Alter monthly PDFs through fetch.py (one at a time)."""
import subprocess, sys
from pathlib import Path
S = Path(os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v12')
for line in open(S / 'cary/work/queue-2013h2-2016.tsv'):
    y, m, n, ts, u = line.rstrip('\n').split('\t')
    if y != '2013' or n.startswith('nonres'): continue
    k = 'resadd' if 'res+add' in n else 'sf' if n.startswith(tuple(x for x in ['jul+2013+sf','aug+2013+sf','sept+2013+sf','oct+2013+sf','nov+2013+sf','dec+2013+sf'])) else 'mf'
    out = f'{k}-{y}-{int(m):02d}.pdf'
    if (S / 'cary/raw' / out).exists(): continue
    r = subprocess.run(['python3', '-I', str(S / 'fetch.py'), str(S / 'cary'), f'https://web.archive.org/web/{ts}id_/{u}', '--out', out], capture_output=True, text=True)
    print(r.returncode, out, r.stdout[:80], flush=True)
    if r.returncode == 3: sys.exit('STOP host')
