# Export each table part's DAG from Filebase RPC as a CAR. Credentials from env only.
import base64, os, sys, urllib.request
tok = base64.b64encode(f"{os.environ['FILEBASE_ACCESS_KEY']}:{os.environ['FILEBASE_SECRET_KEY']}:{os.environ['FILEBASE_BUCKET']}".encode()).decode()
links, outdir = sys.argv[1], sys.argv[2]
cids = [l.strip() for l in open(links) if l.strip()][1:]  # skip archive root
for c in cids:
    out = os.path.join(outdir, c + ".car")
    if os.path.exists(out) and os.path.getsize(out) > 0: print("have", c); continue
    r = urllib.request.Request(f"https://rpc.filebase.io/api/v0/dag/export?arg={c}", method="POST", headers={"Authorization": f"Bearer {tok}"})
    with urllib.request.urlopen(r, timeout=300) as resp, open(out + ".tmp", "wb") as f:
        while True:
            b = resp.read(1 << 20)
            if not b: break
            f.write(b)
    os.rename(out + ".tmp", out); print("got", c, os.path.getsize(out))
