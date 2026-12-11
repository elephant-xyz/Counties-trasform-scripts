"""Re-add table parts to Filebase Kubo RPC with the CLI's add parameters; check the CID.
Credentials come from the environment only and are never printed.
Usage: python3 -I readd-parts.py <tables-dir> <table>=<expected-cid> ..."""
import base64, json, os, sys, uuid, urllib.request
tok = base64.b64encode(f"{os.environ['FILEBASE_ACCESS_KEY']}:{os.environ['FILEBASE_SECRET_KEY']}:{os.environ['FILEBASE_BUCKET']}".encode()).decode()
url = "https://rpc.filebase.io/api/v0/add?pin=true&cid-version=1&raw-leaves=true&chunker=size-262144"
for arg in sys.argv[2:]:
    table, want = arg.split("=")
    data = open(os.path.join(sys.argv[1], table, "part-00000.parquet"), "rb").read()
    b = uuid.uuid4().hex
    body = (f"--{b}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"part-00000.parquet\"\r\n"
            f"Content-Type: application/octet-stream\r\n\r\n").encode() + data + f"\r\n--{b}--\r\n".encode()
    req = urllib.request.Request(url, data=body, method="POST", headers={"Authorization": f"Bearer {tok}", "Content-Type": f"multipart/form-data; boundary={b}"})
    try:
        out = urllib.request.urlopen(req, timeout=1800).read().decode().strip().splitlines()[-1]
        got = json.loads(out).get("Hash")
        print(json.dumps({"table": table, "expected": want, "got": got, "match": got == want}), flush=True)
    except Exception as e:
        print(json.dumps({"table": table, "error": type(e).__name__, "detail": str(e)[:200]}), flush=True)
