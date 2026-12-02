import hashlib, http.client, json, os, time, uuid
import boto3
from compression import zstd  # Python 3.14+
s3 = boto3.client("s3")
def handler(event, context):
    bucket, key = os.environ["BUCKET"], event["key"]
    want_sha, root, token = event["sha256"], event["root"], event["token"]  # token never logged
    zpath, car = "/tmp/in.zst", "/tmp/in.car"; s3.download_file(bucket, key, zpath)
    h = hashlib.sha256(); n = 0
    with open(zpath, "rb") as zf, zstd.ZstdFile(zf) as src, open(car, "wb") as dst:
        while (b := src.read(8 << 20)): h.update(b); dst.write(b); n += len(b)
    os.remove(zpath)
    if h.hexdigest() != want_sha: return {"ok": False, "error": "sha256 mismatch"}
    boundary = uuid.uuid4().hex
    pre = (f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"in.car\"\r\nContent-Type: application/vnd.ipld.car\r\n\r\n").encode()
    post = f"\r\n--{boundary}--\r\n".encode()
    conn = http.client.HTTPSConnection("rpc.filebase.io", timeout=840)
    conn.putrequest("POST", "/api/v0/dag/import?pin-roots=true&stats=true")
    conn.putheader("Authorization", f"Bearer {token}"); conn.putheader("Content-Type", f"multipart/form-data; boundary={boundary}")
    conn.putheader("Content-Length", str(len(pre) + n + len(post))); conn.endheaders(); conn.send(pre)
    with open(car, "rb") as f:
        while (b := f.read(8 << 20)): conn.send(b)
    conn.send(post)
    print(json.dumps({"sent_bytes": n, "t": time.time()}))
    try:
        r = conn.getresponse(); body = r.read(2000).decode("utf-8", "replace")
        print(json.dumps({"status": r.status, "reason": r.reason, "body": body[:1500]}))
        return {"ok": r.status == 200, "status": r.status, "bytes": n}
    except Exception as e:
        print(json.dumps({"response_error": repr(e)[:300]})); return {"ok": None, "error": repr(e)[:300], "bytes": n}
