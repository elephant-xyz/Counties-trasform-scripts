import json,hashlib,base64
def dagjson(o):
    return json.dumps(o,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()
def cid(o):
    mh=b'\x12\x20'+hashlib.sha256(dagjson(o)).digest()
    b=b'\x01'+b'\xa9\x02'+mh
    return 'b'+base64.b32encode(b).decode().lower().rstrip('=')
