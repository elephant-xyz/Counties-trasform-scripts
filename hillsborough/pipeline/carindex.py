"""Minimal CARv1 reader: index block offsets by CID string without loading the file."""
import base64


def _varint(buf, i):
    x = s = 0
    while True:
        b = buf[i]
        x |= (b & 0x7F) << s
        i += 1
        if not b & 0x80:
            return x, i
        s += 7


def _read_varint(f):
    x = s = 0
    while True:
        c = f.read(1)
        if not c:
            return None
        b = c[0]
        x |= (b & 0x7F) << s
        if not b & 0x80:
            return x
        s += 7


def cid_str(cid_bytes):
    return "b" + base64.b32encode(cid_bytes).decode().lower().rstrip("=")


def _cid_len(buf):
    if buf[0] == 0x12 and buf[1] == 0x20:  # CIDv0 (sha2-256 multihash)
        return 34, 0x70
    i = 0
    _, i = _varint(buf, i)       # version
    codec, i = _varint(buf, i)
    _, i = _varint(buf, i)       # mh code
    ln, i = _varint(buf, i)
    return i + ln, codec


def index(path, progress=None):
    """Yield (cid, codec, data_offset, data_len) for every block."""
    with open(path, "rb") as f:
        hl = _read_varint(f)
        f.seek(hl, 1)
        n = 0
        while True:
            start = f.tell()
            ln = _read_varint(f)
            if ln is None:
                return
            body_start = f.tell()
            head = f.read(min(ln, 80))
            cl, codec = _cid_len(head)
            c = head[:cl]
            cs = cid_str(c) if c[0] == 1 else "Qm-v0"
            yield cs, codec, body_start + cl, ln - cl
            f.seek(body_start + ln)
            n += 1
            if progress and n % 1_000_000 == 0:
                progress(n)
