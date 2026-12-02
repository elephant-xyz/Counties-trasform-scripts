"""Read a root block back from the public Filebase gateway and compare its sha2-256 multihash
digest with the digest inside the CID (codec-independent)."""
import sys, base64, hashlib, urllib.request, json
def digest_of(cid):
    assert cid[0] == "b"
    s = cid[1:].upper(); s += "=" * (-len(s) % 8)
    raw = base64.b32decode(s)
    # cidv1: version varint, codec varint, mh code, mh len, digest
    i = 1
    def varint(i):
        n = sh = 0
        while True:
            b = raw[i]; n |= (b & 0x7f) << sh; i += 1
            if not b & 0x80: return n, i
            sh += 7
    codec, i = varint(i); code, i = varint(i); ln, i = varint(i)
    return codec, code, raw[i:i + ln]
out = []
for cid in sys.argv[1:]:
    url = f"https://ipfs.filebase.io/ipfs/{cid}?format=raw"
    codec, code, dg = digest_of(cid)
    try:
        with urllib.request.urlopen(url, timeout=300) as r:
            body = r.read(); st = r.status
        ok = code == 0x12 and hashlib.sha256(body).digest() == dg
        out.append({"cid": cid, "url": url, "http_status": st, "bytes": len(body), "codec": hex(codec), "digest_match": ok})
    except Exception as e:
        out.append({"cid": cid, "url": url, "error": str(e)[:200], "digest_match": False})
print(json.dumps(out, indent=1))
