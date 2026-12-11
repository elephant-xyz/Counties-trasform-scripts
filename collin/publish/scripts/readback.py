"""Read a block back from a gateway and check its bytes hash to the CID (sha2-256 multihash).
Usage: python3 -I readback.py <gateway-base> <cid> [...]  -> JSON lines"""
import sys, json, base64, hashlib, urllib.request, datetime
def digest_of(cid):
    assert cid[0] == "b"
    raw = base64.b32decode(cid[1:].upper() + "=" * (-len(cid[1:]) % 8))
    def varint(b, i):
        v = s = 0
        while True:
            x = b[i]; v |= (x & 0x7F) << s; i += 1; s += 7
            if x < 0x80: return v, i
    _, i = varint(raw, 0); codec, i = varint(raw, i); mh, i = varint(raw, i); ln, i = varint(raw, i)
    assert mh == 0x12 and ln == 32
    return codec, raw[i:i + 32]
gw = sys.argv[1].rstrip("/")
for cid in sys.argv[2:]:
    codec, d = digest_of(cid)
    url = f"{gw}/ipfs/{cid}?format=raw"
    req = urllib.request.Request(url, headers={"Accept": "application/vnd.ipld.raw"})
    body = urllib.request.urlopen(req, timeout=120).read()
    print(json.dumps({"cid": cid, "gateway_url": url, "bytes": len(body), "codec": hex(codec),
                      "digest_match": hashlib.sha256(body).digest() == d,
                      "checked_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")}))
