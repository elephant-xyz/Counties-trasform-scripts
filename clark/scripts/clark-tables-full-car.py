#!/usr/bin/env python3
"""Build one self-contained CAR for Filebase's S3 CAR import (2026-11-30: Filebase refuses a CAR that
links to a block it does not contain). Root = tables root. Blocks: the tables index (tables.car),
every Parquet part as a UnixFS DAG (Kubo add defaults for CIDv1: 256 KiB chunks, raw leaves,
balanced, 174 links per node; each part's computed root must equal the CID in the index), then
every block of the county archive CAR (the index links county_root).
usage: clark-tables-full-car.py <tables_dir> <county.car> <out.car> [--check-only]"""
import hashlib, json, os, sys

def uv_enc(n):
    out = bytearray()
    while True:
        b = n & 0x7F; n >>= 7
        out.append(b | (0x80 if n else 0))
        if not n: return bytes(out)
def uv_dec(b, i):
    r = s = 0
    while True:
        x = b[i]; r |= (x & 0x7F) << s; i += 1
        if x < 0x80: return r, i
        s += 7
B32 = "abcdefghijklmnopqrstuvwxyz234567"
def b32(data):
    bits = "".join(f"{x:08b}" for x in data); bits += "0" * (-len(bits) % 5)
    return "".join(B32[int(bits[i:i + 5], 2)] for i in range(0, len(bits), 5))
def cid_bytes(codec, data): return b"\x01" + uv_enc(codec) + b"\x12\x20" + hashlib.sha256(data).digest()
def cid_str(cb): return "b" + b32(cb)
def pb_field(num, wt, payload): return uv_enc(num << 3 | wt) + (uv_enc(len(payload)) + payload if wt == 2 else payload)
def unixfs_data(filesize, blocksizes):
    d = pb_field(1, 0, uv_enc(2)) + pb_field(3, 0, uv_enc(filesize))
    for s in blocksizes: d += pb_field(4, 0, uv_enc(s))
    return d
def pb_node(links, data):  # links: [(cid_bytes, tsize)]; dag-pb canonical: Links (2) then Data (1)
    out = b""
    for c, ts in links: out += pb_field(2, 2, pb_field(1, 2, c) + pb_field(2, 2, b"") + pb_field(3, 0, uv_enc(ts)))
    return out + pb_field(1, 2, data)

CHUNK, WIDTH = 262144, 174
def unixfs_file(path, emit):
    """returns root cid bytes; emit(cid_bytes, block) for every block (leaves first)"""
    level = []  # (cid, tsize, filesize)
    with open(path, "rb") as f:
        while True:
            c = f.read(CHUNK)
            if not c: break
            cb = cid_bytes(0x55, c); emit(cb, c); level.append((cb, len(c), len(c)))
    if len(level) == 1: return level[0][0]
    while len(level) > 1:
        nxt = []
        for i in range(0, len(level), WIDTH):
            grp = level[i:i + WIDTH]
            node = pb_node([(c, ts) for c, ts, _ in grp], unixfs_data(sum(fs for *_, fs in grp), [fs for *_, fs in grp]))
            cb = cid_bytes(0x70, node); emit(cb, node)
            nxt.append((cb, len(node) + sum(ts for _, ts, _ in grp), sum(fs for *_, fs in grp)))
        level = nxt
    return level[0][0]

tables, county, out = sys.argv[1], sys.argv[2], sys.argv[3]; check = "--check-only" in sys.argv
idx = open(os.path.join(tables, "tables.car"), "rb").read()
n, i = uv_dec(idx, 0); i += n
blocks_idx = []
while i < len(idx):
    n, i = uv_dec(idx, i); blk = idx[i:i + n]; i += n
    j = 0
    for _ in range(3): _, j = uv_dec(blk, j)
    l, j = uv_dec(blk, j); j += l
    blocks_idx.append((blk[:j], blk[j:]))
root_cb, root_body = blocks_idx[0]
doc = json.loads(root_body)
parts = [(t, p["cid"]["/"], os.path.join(tables, t, f"part-{k:05d}.parquet")) for t, v in doc["tables"].items() for k, p in enumerate(v["parts"])]
fo = None if check else open(out + ".tmp", "wb")
if fo:
    hdr = b"\xa2eroots\x81\xd8\x2a" + bytes([0x58, len(root_cb) + 1]) + b"\x00" + root_cb + b"gversion\x01"
    fo.write(uv_enc(len(hdr)) + hdr)
    for cb, body in blocks_idx: fo.write(uv_enc(len(cb) + len(body)) + cb + body)
seen = set(); nblk = [0]
def emit(cb, data):
    if cb in seen or not fo: return
    seen.add(cb); fo.write(uv_enc(len(cb) + len(data)) + cb + data); nblk[0] += 1
for t, want, path in parts:
    got = cid_str(unixfs_file(path, emit))
    print(("OK  " if got == want else "BAD ") + t, got, want if got != want else "", flush=True)
    if got != want: sys.exit(f"STOP: part CID mismatch for {t}")
if fo:
    cb_ = open(county, "rb"); data = cb_.read(64)
    n, i = uv_dec(data, 0); cb_.seek(i + n)  # skip county header, copy its section bytes verbatim
    copied = 0
    while True:
        chunk = cb_.read(1 << 24)
        if not chunk: break
        fo.write(chunk); copied += len(chunk)
    fo.close(); os.replace(out + ".tmp", out)
    print(json.dumps({"out": out, "root": cid_str(root_cb), "partBlocks": nblk[0], "countyBytesCopied": copied, "bytes": os.path.getsize(out)}))
