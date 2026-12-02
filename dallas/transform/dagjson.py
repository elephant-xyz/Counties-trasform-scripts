"""Minimal DAG-JSON encoder + CIDv1(dag-json, sha2-256) for verifying reconstructed entities."""
import hashlib, base64, json, math

def _enc(v):
    if v is None: return "null"
    if v is True: return "true"
    if v is False: return "false"
    if isinstance(v, int): return str(v)
    if isinstance(v, float):
        if v.is_integer() and abs(v) < 2**53: return repr(v)  # caller decides int vs float
        return repr(v)
    if isinstance(v, str): return json.dumps(v, ensure_ascii=False)
    if isinstance(v, list): return "[" + ",".join(_enc(x) for x in v) + "]"
    if isinstance(v, dict):
        ks = sorted(v.keys(), key=lambda k: k.encode())
        return "{" + ",".join(json.dumps(k, ensure_ascii=False) + ":" + _enc(v[k]) for k in ks) + "}"
    raise TypeError(type(v))

def encode(v): return _enc(v).encode()

def cid(v):
    d = hashlib.sha256(encode(v)).digest()
    raw = bytes([0x01, 0xa9, 0x02, 0x12, 0x20]) + d   # cidv1, dag-json 0x0129 varint, sha2-256, 32 bytes
    return "b" + base64.b32encode(raw).decode().lower().rstrip("=")
