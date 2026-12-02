"""Make a complete tables CAR: the tables root block (from export-tables' tables.car) plus every block of every part file,
fetched from the gateway as CARs and each block checked against its own hash. Filebase dag/import now refuses a CAR whose
DAG is incomplete. Writes <out dir>/tables.car and hard-links the parquet parts, so `elephant-cli upload <out dir>` works.
Usage: tables_full_car.py <tables dir> <out dir> <gateway>"""
import hashlib, json, os, re, subprocess, sys

SRC, OUT, GW = sys.argv[1], sys.argv[2], sys.argv[3].rstrip("/")
os.makedirs(OUT, exist_ok=True)


def varint(b, i):
    n = s = 0
    while True:
        x = b[i]; i += 1; n |= (x & 0x7F) << s; s += 7
        if x < 0x80:
            return n, i


def enc(n):
    o = bytearray()
    while True:
        x = n & 0x7F; n >>= 7
        o.append(x | (0x80 if n else 0))
        if not n:
            return bytes(o)


def blocks(b):
    hl, i = varint(b, 0); i += hl
    while i < len(b):
        ln, j = varint(b, i); end = j + ln
        v, k = varint(b, j)
        if v != 1:
            raise SystemExit("CIDv0 block not expected")
        _, k = varint(b, k)            # codec
        mh, k = varint(b, k); ml, k = varint(b, k)
        digest = b[k:k + ml]; k += ml
        yield b[j:k], b[k:end], mh, digest
        i = end


root = open(f"{SRC}/tables.car", "rb").read()
hl, i = varint(root, 0); header = root[:i + hl]
out = bytearray(root)  # header + root block
seen = set(c for c, _, _, _ in blocks(root))
parts = re.findall(r'"/":"(baf[a-z0-9]+)"', root.decode("latin1"))
for t in sorted(os.listdir(SRC)):
    if os.path.isdir(f"{SRC}/{t}"):
        os.makedirs(f"{OUT}/{t}", exist_ok=True)
        for f in os.listdir(f"{SRC}/{t}"):
            if not os.path.exists(f"{OUT}/{t}/{f}"):
                os.link(f"{SRC}/{t}/{f}", f"{OUT}/{t}/{f}")
n = 0
for c in parts:
    b = subprocess.run(["curl", "-sf", "-m", "1800", "-H", "Accept: application/vnd.ipld.car", f"{GW}/ipfs/{c}?format=car"],
                       capture_output=True).stdout
    if not b:
        raise SystemExit(f"fetch failed {c}")
    for cid, data, mh, digest in blocks(b):
        if mh != 0x12 or hashlib.sha256(data).digest() != digest:
            raise SystemExit(f"bad block in {c}")
        if cid not in seen:
            seen.add(cid); out += enc(len(cid) + len(data)) + cid + data; n += 1
    print(c, len(b), "bytes ok", flush=True)
open(f"{OUT}/tables.car", "wb").write(out)
print("parts", len(parts), "blocks added", n, "car bytes", len(out))
