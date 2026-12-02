#!/bin/bash
# svc.sh <url> <label> : probe an ArcGIS REST directory/layer (f=json) and print a short summary
H="$(cd "$(dirname "$0")" && pwd)"; cd "${PERMITS_WORK_DIR:?set PERMITS_WORK_DIR}"
node "$H/probe.mjs" "$1" "$2" --head 0 | head -1
f=$(ls -t source/_probes/files/*_"$2" 2>/dev/null | head -1)
python3 -I - "$f" <<'PY'
import json,sys
try:
    j=json.load(open(sys.argv[1]))
except Exception as e:
    print('not json:', open(sys.argv[1],'rb').read(300)); sys.exit()
if 'error' in j: print('error', j['error'])
if j.get('folders'): print('folders', j['folders'])
if j.get('services'): print('services', [s['name']+':'+s['type'].replace('Server','') for s in j['services']])
if j.get('layers') or j.get('tables'): print('layers', [(l['id'],l['name']) for l in j.get('layers',[])], 'tables', [(l['id'],l['name']) for l in j.get('tables',[])])
if j.get('fields'): print('name', j.get('name'), '| fields', [f['name'] for f in j['fields']])
if 'count' in j: print('count', j['count'])
if j.get('features'): print('features', json.dumps([f['attributes'] for f in j['features'][:3]])[:1500])
PY
sleep 1.5
