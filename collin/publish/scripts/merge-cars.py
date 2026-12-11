# Merge CARv1 files into one CAR whose header is taken from the first file.
# Verifies every block's sha2-256 multihash and dedupes by CID.
# Then checks the DAG under the root is complete (dag-pb and dag-cbor links walked).
import sys, hashlib
def uv(b, i):
    x = s = 0
    while True:
        c = b[i]; i += 1; x |= (c & 0x7f) << s; s += 7
        if c < 0x80: return x, i
def readcar(path):
    data = open(path, "rb").read()
    hl, i = uv(data, 0); header = data[:i + hl]; i += hl
    while i < len(data):
        l, j = uv(data, i); end = j + l
        if data[j] == 0x12 and data[j+1] == 0x20: cl = 34; codec = 0x70
        else:
            k = j; _, k = uv(data, k); codec, k = uv(data, k); _, k = uv(data, k); ml, k = uv(data, k); cl = k + ml - j
        cid = data[j:j+cl]; blk = data[j+cl:end]
        yield header, cid, codec, blk
        i = end
def mh_ok(cid, blk):
    d = cid[-32:]
    return hashlib.sha256(blk).digest() == d and cid[-34:-32] == b"\x12\x20"
def links(codec, blk):
    out = []
    if codec == 0x70:  # dag-pb: PBNode field 2 = PBLink, PBLink field 1 = Hash
        i = 0
        while i < len(blk):
            key, i = uv(blk, i); wt = key & 7
            if wt == 2:
                l, i = uv(blk, i); seg = blk[i:i+l]; i += l
                if key >> 3 == 2:
                    k = 0
                    while k < len(seg):
                        kk, k = uv(seg, k)
                        if kk & 7 == 2:
                            ll, k = uv(seg, k)
                            if kk >> 3 == 1: out.append(bytes(seg[k:k+ll]))
                            k += ll
                        elif kk & 7 == 0: _, k = uv(seg, k)
                        else: raise ValueError("pb wt")
            elif wt == 0: _, i = uv(blk, i)
            else: raise ValueError("pb wt")
    elif codec == 0x71:  # dag-cbor: find tag 42 byte strings
        i = 0
        while True:
            i = blk.find(b"\xd8\x2a", i)
            if i < 0: break
            j = i + 2; ib = blk[j]; mt, ai = ib >> 5, ib & 31
            if mt == 2:
                if ai < 24: n, j = ai, j+1
                elif ai == 24: n, j = blk[j+1], j+2
                elif ai == 25: n, j = int.from_bytes(blk[j+1:j+3], "big"), j+3
                else: i += 2; continue
                c = blk[j:j+n]
                if c[:1] == b"\x00": out.append(bytes(c[1:]))
            i += 2
    elif codec == 0x0129:  # dag-json: {"/": "b..."} links
        import json, base64
        def walk(o):
            if isinstance(o, dict):
                if set(o) == {"/"} and isinstance(o["/"], str) and o["/"].startswith("b"):
                    t = o["/"][1:].upper(); t += "=" * (-len(t) % 8)
                    out.append(base64.b32decode(t)); return
                for v in o.values(): walk(v)
            elif isinstance(o, list):
                for v in o: walk(v)
        walk(json.loads(blk))
    return out
out_path, inputs = sys.argv[1], sys.argv[2:]
seen = {}; header = None; bad = 0; dup = 0
with open(out_path, "wb") as f:
    for p in inputs:
        for h, cid, codec, blk in readcar(p):
            if header is None: header = h; f.write(h)
            if cid in seen: dup += 1; continue
            if not mh_ok(cid, blk): bad += 1; continue
            seen[cid] = (codec, blk if codec in (0x70, 0x71, 0x0129) else None)
            sec = cid + blk; n = len(sec); v = bytearray()
            while True:
                b = n & 0x7f; n >>= 7
                if n: v.append(b | 0x80)
                else: v.append(b); break
            f.write(bytes(v) + sec)
# root from header: find tag-42 cid in header
roots = links(0x71, header[ uv(header,0)[1]: ])
missing = set(); stack = list(roots); visited = set()
while stack:
    c = stack.pop()
    if c in visited: continue
    visited.add(c)
    if c not in seen: missing.add(c); continue
    codec, blk = seen[c]
    if blk is not None: stack.extend(links(codec, blk))
print(f"blocks={len(seen)} dup={dup} bad_hash={bad} reachable={len(visited)} missing={len(missing)} roots={len(roots)}")
