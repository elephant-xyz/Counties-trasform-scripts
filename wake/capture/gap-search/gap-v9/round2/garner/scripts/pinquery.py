# usage: pinquery.py <layer_url> <pinfield> <outdir> <prefix>  -- queries target PINs in batches of 80 via the polite fetcher
import csv, sys, json, subprocess, urllib.parse, os
layer, fld, out, pre = sys.argv[1:5]
pins = sorted({r['pin'] for r in csv.DictReader(open(os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/garner-no-permit.csv'))})
for i in range(0, len(pins), 80):
    b = pins[i:i+80]; name = f'{pre}-{i//80:03d}.json'
    if os.path.exists(os.path.join(out, 'raw', name)): continue
    w = f"{fld} IN ({','.join(repr(p) for p in b)})"
    url = layer + '/query?' + urllib.parse.urlencode({'where': w, 'outFields': '*', 'returnGeometry': 'false', 'f': 'json'})
    rc = subprocess.run([os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/round2/garner/scripts/pf', out, url, name]).returncode
    if rc != 0: sys.exit(rc)
