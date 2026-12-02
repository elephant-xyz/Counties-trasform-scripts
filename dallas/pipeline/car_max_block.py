"""Report block count and the largest block (CID + data bytes) in a CARv1 file."""
import sys
def varint(f):
    shift = 0; res = 0
    while True:
        b = f.read(1)
        if not b: return None
        b = b[0]; res |= (b & 0x7f) << shift
        if not b & 0x80: return res
        shift += 7
with open(sys.argv[1], 'rb') as f:
    h = varint(f); f.read(h)
    n = 0; mx = 0; over = 0
    while True:
        l = varint(f)
        if l is None: break
        f.seek(l, 1); n += 1; mx = max(mx, l)
        if l > 2 * 1024 * 1024: over += 1
print({"blocks": n, "max_section_bytes": mx, "sections_over_2MiB": over})
