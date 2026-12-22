#!/usr/bin/env python3
"""Add a parcel's rows of bulk ArcGIS layer captures to Clark County input zips, as listed captures.

Each layer is an Oracle `arcgis-layer` bulk capture (raw/<page>.json.gz pages and receipts.ndjson with each page's
request), e.g. s3://elephant-oracle-prepare/prepare/nv/clark/gis-accela-xapo-points/bulk/<captureId>/. For every input
zip, the parcel's rows of each layer are written to captures/<name>.html as [{attributes, request}] (request: the
page's lexicon source_http_request) and listed in captures.json; a parcel with no row gets no capture of that layer.
The rest of the zip is copied unchanged. The handler (handler.js) reads `xapo` (address points, key `parcel`) and
`assessor` (the Assessor extract GISMO/Address/MapServer/2, key `APN`).

  python3 clark/bulk-atlas/add_pages.py --in zips/ --out zips-pages/ \\
      --layer xapo=raw/gis-accela-xapo-points/<captureId> [--layer assessor=raw/assessor-extract/<captureId>]

Python 3.9+, standard library only. Rows are held as compact JSON (about 200 bytes per address point).
"""
import argparse
import glob
import gzip
import json
import os
import sys
import zipfile

KEYS = {'xapo': 'parcel', 'assessor': 'APN'}
ZIP_TIME = (1980, 1, 1, 0, 0, 0)


def lexicon_request(req):
    """A receipt's request ({method, url, params}) -> lexicon source_http_request."""
    params = req.get('params') or {}
    return {'method': req.get('method', 'GET'), 'url': req['url'],
            'multiValueQueryString': {k: (v if isinstance(v, list) else [str(v)]) for k, v in params.items()}}


def load_layer(name, path, wanted):
    key = KEYS[name]
    receipts = {}
    with open(os.path.join(path, 'receipts.ndjson')) as f:
        for line in f:
            if line.strip():
                r = json.loads(line)
                receipts[int(r['page'])] = lexicon_request(r['request'])
    rows = {}
    for page_file in sorted(glob.glob(os.path.join(path, 'raw', '*.json.gz'))):
        page = int(os.path.basename(page_file).split('.')[0])
        if page not in receipts:
            raise SystemExit(f'{name}: {page_file} has no receipt')
        req = json.dumps(receipts[page], separators=(',', ':'))
        with gzip.open(page_file, 'rt') as f:
            doc = json.load(f)
        for feat in doc.get('features', []):
            a = feat.get('attributes') or {}
            pid = str(a.get(key) or '').strip()
            if pid and (wanted is None or pid in wanted):
                rows.setdefault(pid, []).append('{"attributes":%s,"request":%s}' % (json.dumps(a, separators=(',', ':')), req))
    return rows


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--in', dest='src', required=True)
    ap.add_argument('--out', required=True)
    ap.add_argument('--layer', action='append', required=True, help='name=dir, name one of ' + ', '.join(KEYS))
    a = ap.parse_args()
    zips = sorted(glob.glob(os.path.join(a.src, '*.zip')))
    wanted = {os.path.basename(z)[:-4] for z in zips}
    layers = {}
    for spec in a.layer:
        name, path = spec.split('=', 1)
        if name not in KEYS:
            raise SystemExit(f'unknown layer {name}')
        layers[name] = load_layer(name, path, wanted)
        print(f'{name}: rows for {len(layers[name])} of {len(wanted)} parcels', file=sys.stderr)
    os.makedirs(a.out, exist_ok=True)
    added = {n: 0 for n in layers}
    for z in zips:
        with zipfile.ZipFile(z) as zi:
            files = {i.filename: zi.read(i.filename) for i in zi.infolist() if not i.is_dir()}
        pid = json.loads(files['parcel.json'])['parcel_identifier'] if 'parcel.json' in files else os.path.basename(z)[:-4]
        caps = json.loads(files['captures.json'])
        listed = [c for c in caps.get('captures', [])]
        for name, rows in layers.items():
            if pid not in rows:
                continue
            path = f'captures/{name}.html'
            files[path] = ('[' + ','.join(rows[pid]) + ']').encode()
            listed = [c for c in listed if c.get('name') != name] + [{'name': name, 'path': path}]
            added[name] += 1
        caps['captures'] = listed
        files['captures.json'] = json.dumps(caps, separators=(',', ':')).encode()
        tmp = os.path.join(a.out, os.path.basename(z) + '.tmp')
        with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as zo:
            for n in sorted(files):
                zo.writestr(zipfile.ZipInfo(n, ZIP_TIME), files[n])
        os.replace(tmp, os.path.join(a.out, os.path.basename(z)))
    print(json.dumps({'zips': len(zips), 'added': added}))


if __name__ == '__main__':
    main()
