#!/usr/bin/env python3
# Resumable download of every part of the published county tables (UnixFS files on the Filebase gateway).
import json, subprocess, os, sys
d = os.path.join(os.environ['MECKLENBURG_WORK_DIR'], 'base', 'county-tables'); os.chdir(d)
t = json.load(open('tables-root.json'))
for name, v in t['tables'].items():
    for i, p in enumerate(v['parts']):
        out = f'{name}-{i:05d}.parquet'
        if os.path.exists(out) and os.path.getsize(out) == p['bytes']: continue
        for a in range(8):
            r = subprocess.run(['curl', '-sS', '--fail', '-m', '1800', '-o', out + '.part', 'https://ipfs.filebase.io/ipfs/' + p['cid']['/']])
            if r.returncode == 0 and os.path.getsize(out + '.part') == p['bytes']: os.rename(out + '.part', out); break
        print(name, i, p['bytes'], 'ok' if os.path.exists(out) else 'FAILED', flush=True)
print('TABLES_DONE', flush=True)
