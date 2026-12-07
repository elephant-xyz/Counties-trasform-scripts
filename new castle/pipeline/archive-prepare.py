"""Archive New Castle DE to s3://elephant-oracle-prepare in the team kit's prepare layout
(skills/use-oracle/reference/prepare-archive.md, receipt schema oracle.prepare-receipt.v1).
Same captureId, If-None-Match and receipt-last rules as services/lib/prepare-archive.ts.
Usage: NEW_CASTLE_WORK_DIR=<work dir> AWS_PROFILE=<profile> python3 pipeline/archive-prepare.py [--upload]"""
import base64, hashlib, json, os, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

BUCKET, STATE, COUNTY = 'elephant-oracle-prepare', 'de', 'new-castle'
WORK = os.environ['NEW_CASTLE_WORK_DIR']
SRC = f'{WORK}/source'
RUN = 'new castle 2026-12-02'
TYPES = {'html': 'text/html', 'json': 'application/json', 'ndjson': 'application/x-ndjson', 'geojson': 'application/geo+json',
         'csv': 'text/csv', 'txt': 'text/plain', 'log': 'text/plain', 'gz': 'application/gzip', 'parquet': 'application/vnd.apache.parquet',
         'car': 'application/vnd.ipld.car', 'zip': 'application/zip'}
SKIP = ('.tmp', '.part', '.partial', '.crdownload', '.pem', '.key', '.env')


def iso(ts): return datetime.fromtimestamp(ts, timezone.utc).isoformat().replace('+00:00', 'Z')


def files_of(root, only=None):
    out = []
    for d, _, names in os.walk(root):
        for n in names:
            p = os.path.join(d, n); rel = os.path.relpath(p, root)
            if os.path.islink(p) or n.endswith(SKIP) or n.startswith('.') or (rel == 'receipt.json'):
                continue
            if only and not only(rel): continue
            out.append((rel, p))
    return out


def sha(p):
    h = hashlib.sha256()
    with open(p, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''): h.update(b)
    return h.hexdigest()


def captures():
    """(source, kind, root, file filter, details) for every New Castle capture."""
    out = []
    for name in sorted(os.listdir(SRC)):
        d = f'{SRC}/{name}'
        if not os.path.isdir(d) or name in ('pages', 'live-tables'): continue
        s = json.load(open(f'{d}/summary.json'))
        source = 'permits-new-castle' if name.startswith('permits-') else 'fema-nfhl' if name.startswith('flood-') else f'gis-{name}'
        out.append((source, 'bulk', d, None, dict(capturedAt=s['finished_at'], tool='county-repair-job fetch.mjs arcgis-layer (backfill)',
                    request={'method': 'GET', 'url': s['layer'] + '/query'}, notes=f'layer {name}: {s.get("rows")} rows in {s.get("pages_fetched")} pages; page URLs in pages/*.meta.json',
                    localPath=f'source/{name}')))
    s = json.load(open(f'{SRC}/summary.json'))
    top = lambda rel: rel in ('rows.ndjson.gz', 'summary.json') or rel.startswith('pages/')
    out.append(('gis-parcels', 'bulk', SRC, top, dict(capturedAt=s['finished_at'], tool='county-repair-job fetch.mjs arcgis-layer (backfill)',
                request={'method': 'GET', 'url': s['layer'] + '/query'}, notes=f'Parcels layer: {s["rows"]} rows in {s["pages_fetched"]} pages; page URLs in pages/*.meta.json',
                localPath='source')))
    out.append(('publish', 'derived', f'{SRC}/live-tables', None, dict(capturedAt=iso(os.path.getmtime(f'{SRC}/live-tables')),
                tool='Atlas live tables download (backfill)', notes='New Castle County group tables as live in Atlas before atlas#268',
                localPath='source/live-tables', derivedFrom=['atlas counties/DE/new-castle.json before #268'])))
    srcs = sorted({c[0] for c in out if c[1] == 'bulk'})
    for slug, label in (('new-castle-de', 'county'), ('new-castle-de-permits', 'property_improvement')):
        d = f'{WORK}/{slug}/convert-full'
        out.append(('publish', 'derived', d, None, dict(capturedAt=iso(os.path.getmtime(f'{d}/export.json')),
                    tool=f'county-repair-job convert-chain.sh {label} (Elephant CLI 2 hash, validate, export-tables)',
                    notes=f'{label} data group published in elephant-xyz/atlas#268: CAR, validation, tables', run=RUN,
                    localPath=f'{slug}/convert-full', derivedFrom=[f'prepare/{STATE}/{COUNTY}/{s}/bulk' for s in srcs])))
    return out


def aws(*a, check=True):
    r = subprocess.run(['aws', *a], capture_output=True, text=True, env=os.environ)
    if check and r.returncode: raise RuntimeError(r.stderr.strip()[-400:])
    return r


def put(key, path, meta):
    r = aws('s3api', 'put-object', '--bucket', BUCKET, '--key', key, '--body', path, '--content-type', meta['contentType'],
            '--checksum-sha256', base64.b64encode(bytes.fromhex(meta['sha256'])).decode(), '--metadata', f'sha256={meta["sha256"]}',
            '--if-none-match', '*', check=False)
    if r.returncode == 0: return 1
    if 'PreconditionFailed' in r.stderr or '412' in r.stderr: return 0
    raise RuntimeError(f'{key}: {r.stderr.strip()[-300:]}')


def archive(source, kind, root, only, det, upload):
    fl = files_of(root, only)
    assert len(fl) <= 50000, f'{root}: {len(fl)} files'
    with ThreadPoolExecutor(8) as ex:
        desc = list(ex.map(lambda f: {'name': f[0], 'bytes': os.path.getsize(f[1]), 'sha256': sha(f[1]),
                                      'contentType': TYPES.get(f[0].rsplit('.', 1)[-1].lower(), 'application/octet-stream')}, fl))
    cid = hashlib.sha256(''.join(f'{d["sha256"]}  {d["name"]}\n' for d in sorted(desc, key=lambda d: d['name'].encode())).encode()).hexdigest()
    prefix = f'prepare/{STATE}/{COUNTY}/{source}/{kind}/{cid}'
    res = {'prefix': prefix, 'files': len(desc), 'bytes': sum(d['bytes'] for d in desc), 'uploaded': 0}
    if not upload: return res
    if aws('s3api', 'head-object', '--bucket', BUCKET, '--key', f'{prefix}/receipt.json', check=False).returncode == 0:
        return {**res, 'skipped': 'receipt exists'}
    with ThreadPoolExecutor(8) as ex:
        res['uploaded'] = sum(ex.map(lambda i: put(f'{prefix}/{desc[i]["name"]}', fl[i][1], desc[i]), range(len(fl))))
    receipt = {'schema': 'oracle.prepare-receipt.v1', 'state': STATE, 'county': COUNTY, 'source': source, 'kind': kind,
               'parcelId': None, 'parcelKey': None, 'instrument': None, 'instrumentKey': None, 'captureId': cid,
               'capturedAt': det['capturedAt'], 'archivedAt': iso(datetime.now().timestamp()), 'tool': det['tool'],
               'request': det.get('request'), 'notes': det.get('notes'), 'run': det.get('run', RUN), 'localPath': det['localPath'],
               'derivedFrom': det.get('derivedFrom'), 'harvestStatus': None, 'harvestMode': None, 'docType': None,
               'recordedDate': None, 'pages': None, 'part': None, 'files': desc}
    with tempfile.NamedTemporaryFile('w', suffix='.json', delete=False) as t:
        t.write((json.dumps(receipt) if len(desc) > 2000 else json.dumps(receipt, indent=2)) + '\n')
    put(f'{prefix}/receipt.json', t.name, {'contentType': 'application/json', 'sha256': sha(t.name)})
    os.unlink(t.name)
    return res


if __name__ == '__main__':
    upload = '--upload' in sys.argv
    tot = [0, 0]
    for c in captures():
        r = archive(*c, upload)
        tot[0] += r['files']; tot[1] += r['bytes']
        print(json.dumps(r), flush=True)
    print(f'TOTAL {len(captures())} captures, {tot[0]} files, {tot[1] / 1e9:.2f} GB, upload={upload}')
