#!/usr/bin/env python3
"""Unpack the published Wake County CAR (linked layout, elephant-cli 1.x) back into per-property
output directories that `elephant-cli hash --linked` turns into the very same CIDs.

Entity blocks are written byte for byte as they are in the archive. Relationship blocks and data-group
roots are rewritten with ./<file>.json links in place of the CIDs (that is what hash replaces again).
File names follow the transform's classes; they do not enter any CID.

usage: car_unpack.py <car> <out-dir> [--zip] [--only id1,id2,...] [--limit N] [--ids-out file]
  --zip      write <out-dir>/<request_identifier>.zip (files under <id>/data/) instead of directories
  --only     write only these request identifiers (property ids)
  --ids-out  write every property id with its published property_cid / data-group cids as TSV
"""
import base64, io, json, os, sys, zipfile


def varint(buf, pos):
    shift = val = 0
    while True:
        b = buf[pos]; pos += 1
        val |= (b & 0x7F) << shift
        if b < 0x80:
            return val, pos
        shift += 7


def cid_str(b):
    return 'b' + base64.b32encode(b).decode().lower().rstrip('=')


def cid_bytes(s):
    assert s[0] == 'b', s
    t = s[1:].upper()
    return base64.b32decode(t + '=' * (-len(t) % 8))


def index(path):
    idx = {}
    with open(path, 'rb') as f:
        data = f.read(16)
        hl, p = varint(data, 0)
        off = p + hl
        f.seek(off)
        size = os.path.getsize(path)
        while off < size:
            f.seek(off)
            head = f.read(16)
            ln, p = varint(head, 0)
            start = off + p
            f.seek(start)
            cb = f.read(min(ln, 80))
            q = 0
            ver, q = varint(cb, q)
            assert ver == 1, 'CIDv1 expected'
            _, q = varint(cb, q)
            _, q = varint(cb, q)
            dl, q = varint(cb, q)
            q += dl
            idx[cb[:q]] = ((start + q) << 24) | (ln - q)
            off = start + ln
    root = None
    return idx


class Car:
    def __init__(self, path):
        self.f = open(path, 'rb')
        self.idx = index(path)
        head = open(path, 'rb').read(200)
        self.blocks = len(self.idx)

    def get(self, cid):
        v = self.idx.get(cid_bytes(cid))
        if v is None:
            raise KeyError(cid)
        self.f.seek(v >> 24)
        return self.f.read(v & 0xFFFFFF)

    def json(self, cid):
        return json.loads(self.get(cid))


def cls_of(key):
    a, b = key.split('_has_', 1)
    return a, ('address' if b == 'mailing_address' else b)


def unpack_property(car, entry):
    files = {}
    names = {}  # entity cid -> file name
    counters = {}

    def entity(cid, cls):
        if cid in names:
            return names[cid]
        n = counters.get(cls, 0) + 1
        counters[cls] = n
        name = f'{cls}.json' if n == 1 else f'{cls}_{n}.json'
        names[cid] = name
        files[name] = car.get(cid)
        return name

    rid = None
    groups = entry['data_groups']
    # property first so its file is property.json
    for schema in sorted(groups, key=lambda s: 0 if s == SEED else 1):
        root = car.json(groups[schema]['/'])
        rels_out = {}
        for key in sorted(root['relationships']):
            val = root['relationships'][key]
            fc, tc = cls_of(key)
            lst = val if isinstance(val, list) else [val]
            out = []
            for i, ln in enumerate(lst, 1):
                r = car.json(ln['/'])
                assert set(r) == {'from', 'to'}, r.keys()
                fn = entity(r['from']['/'], fc)
                tn = entity(r['to']['/'], tc)
                rn = f'relationship_{key}_{i}.json'
                assert rn not in files
                files[rn] = json.dumps({'from': {'/': './' + fn}, 'to': {'/': './' + tn}}, separators=(',', ':')).encode()
                out.append({'/': './' + rn})
            rels_out[key] = out if isinstance(val, list) else out[0]
        extra = set(root) - {'label', 'relationships'}
        assert not extra, extra
        files[f'{schema}.json'] = json.dumps({'label': root['label'], 'relationships': rels_out}, separators=(',', ':')).encode()
    prop = json.loads(files['property.json'])
    rid = prop['request_identifier']
    return rid, files


SEED = 'bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu'


def main():
    a = sys.argv[1:]
    car_path, out = a[0], a[1]
    use_zip = '--zip' in a
    only = set(a[a.index('--only') + 1].split(',')) if '--only' in a else None
    limit = int(a[a.index('--limit') + 1]) if '--limit' in a else None
    ids_out = a[a.index('--ids-out') + 1] if '--ids-out' in a else None
    with open(car_path, 'rb') as f:
        h = f.read(200)
    hl, p = varint(h, 0)
    car = Car(car_path)
    # root from header (dag-cbor {roots:[cid], version:1}); find the CountyIndex block by label
    hdr = h[p:p + hl]
    i = hdr.find(b'\xd8\x2a')  # tag 42
    ln, q = (hdr[i + 3], i + 4) if hdr[i + 2] == 0x58 else (None, None)
    root_cid = cid_str(hdr[q + 1:q + ln])  # skip 0x00 multibase prefix
    rootb = car.json(root_cid)
    assert rootb['label'] == 'CountyIndex', rootb.get('label')
    print(json.dumps({'root': root_cid, 'blocks': car.blocks, 'properties': rootb['properties'], 'shards': len(rootb['shards'])}), file=sys.stderr)
    os.makedirs(out, exist_ok=True)
    ids = open(ids_out, 'w') if ids_out else None
    n = written = 0
    seen = set()
    for sh in rootb['shards']:
        for entry in car.json(sh['/'])['properties']:
            n += 1
            rid, files = unpack_property(car, entry)
            assert rid not in seen, rid
            seen.add(rid)
            if ids:
                dg = entry['data_groups']
                ids.write('\t'.join([rid, entry['property_cid']['/']] + [f'{k}={dg[k]["/"]}' for k in sorted(dg)]) + '\n')
            if only is not None and rid not in only:
                continue
            if limit is not None and written >= limit:
                continue
            if use_zip:
                with zipfile.ZipFile(f'{out}/{rid}.zip', 'w', zipfile.ZIP_DEFLATED) as z:
                    for fn, b in sorted(files.items()):
                        z.writestr(fn, b)
            else:
                d = f'{out}/{rid}'
                os.makedirs(d, exist_ok=True)
                for fn, b in files.items():
                    with open(f'{d}/{fn}', 'wb') as w:
                        w.write(b)
            written += 1
    if ids:
        ids.close()
    print(json.dumps({'properties_in_index': n, 'unique_ids': len(seen), 'written': written}))


if __name__ == '__main__':
    main()
