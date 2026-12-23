"""Print <table>=<part cid> lines from a tables.car root block (single-part tables only)."""
import json, sys
b = open(sys.argv[1], "rb").read()
def varint(b, i):
    x = s = 0
    while True:
        c = b[i]; i += 1; x |= (c & 0x7f) << s; s += 7
        if c < 0x80: return x, i
n, i = varint(b, 0); i += n
n, j = varint(b, i); blk = b[j:j + n]
k = 0; _, k = varint(blk, k); _, k = varint(blk, k); _, k = varint(blk, k); ln, k = varint(blk, k)
d = json.loads(blk[k + ln:])
for t, v in sorted(d["tables"].items()):
    assert len(v["parts"]) == 1, t
    print(f"{t}={v['parts'][0]['cid']['/']}")
