"""Filebase transfers of the County builds (Atlas 197 and the Atlas 215 gap fill).
usage: upload.py <subcommand> <args>   (Filebase keys and bucket from $FILEBASE_ENV_FILE)
Library: `from upload import mpu` gives the S3 multipart helpers (create, upload_part, complete, head, BUCKET, env_fb)."""
import subprocess, sys
import types


def _ns(d):
    """A library section's names as attributes (what `import <section>` gave before)."""
    return types.SimpleNamespace(**{k: v for k, v in d.items() if not k.startswith('__')})


class _Lazy:
    """A library section built on first use (mpu reads $FILEBASE_ENV_FILE, which range-get and readback do not need)."""
    def __init__(self, make):
        self._make, self._ns = make, None

    def __getattr__(self, k):
        if self._ns is None:
            self._ns = self._make()
        return getattr(self._ns, k)


# ---- s3: was s3.sh (the same bash, run unchanged): aws with the Filebase endpoint and the keys from $FILEBASE_ENV_FILE
_SH_S3 = r"""set -a; . "$FILEBASE_ENV_FILE"; set +a
export AWS_ACCESS_KEY_ID="$FILEBASE_ACCESS_KEY" AWS_SECRET_ACCESS_KEY="$FILEBASE_SECRET_KEY"
exec aws --endpoint-url https://s3.filebase.com --region us-east-1 "$@"
"""


def cmd_s3():
    """s3 <aws args>: aws --endpoint-url https://s3.filebase.com with the Filebase keys from $FILEBASE_ENV_FILE"""
    sys.exit(subprocess.run(["bash", "-c", _SH_S3, "s3", *sys.argv[1:]]).returncode)


# ---- mpu (library): was mpu.py
def _lib_mpu():
    """S3 multipart helpers over the s3 subcommand (aws s3api with the Filebase endpoint). Parts may be uploaded in any order; each
upload_part returns (ETag, md5 hex of the bytes sent, size) and the completed object's ETag must be
md5(concat(part md5s))-N, which proves the object is exactly these parts in part-number order."""
    import hashlib, json, os, subprocess, time

    S3 = ["bash", "-c", _SH_S3, "s3"]
    env_fb = dict(l.strip().split("=", 1) for l in open(os.path.expandvars("$FILEBASE_ENV_FILE")) if "=" in l)
    BUCKET = env_fb["FILEBASE_BUCKET"]


    def api(*args, retries=6):
        delay = 10
        for attempt in range(retries):
            p = subprocess.run([*S3, "s3api", *args, "--output", "json"], capture_output=True, text=True)
            if p.returncode == 0:
                return json.loads(p.stdout) if p.stdout.strip() else {}
            if attempt == retries - 1:
                raise RuntimeError(f"s3api {args[0]}: {p.stderr[-500:]}")
            time.sleep(delay); delay *= 2


    def create(key, meta=None):
        return api("create-multipart-upload", "--bucket", BUCKET, "--key", key, *(["--metadata", meta] if meta else []))["UploadId"]


    def md5_of(path):
        h = hashlib.md5()
        with open(path, "rb") as f:
            while b := f.read(1 << 24):
                h.update(b)
        return h.hexdigest()


    def upload_part(key, uid, n, path):
        md5 = md5_of(path)
        r = api("upload-part", "--bucket", BUCKET, "--key", key, "--upload-id", uid, "--part-number", str(n), "--body", path)
        et = r["ETag"].strip('"')
        if et != md5:
            raise RuntimeError(f"{key} part {n}: ETag {et} != md5 {md5}")
        return {"n": n, "etag": et, "size": os.path.getsize(path)}


    def complete(key, uid, parts):
        parts = sorted(parts, key=lambda p: p["n"])
        if [p["n"] for p in parts] != list(range(1, len(parts) + 1)):
            raise RuntimeError(f"{key}: part numbers {[p['n'] for p in parts]}")
        doc = {"Parts": [{"PartNumber": p["n"], "ETag": '"' + p["etag"] + '"'} for p in parts]}
        r = api("complete-multipart-upload", "--bucket", BUCKET, "--key", key, "--upload-id", uid, "--multipart-upload", json.dumps(doc))
        want = hashlib.md5(b"".join(bytes.fromhex(p["etag"]) for p in parts)).hexdigest() + f"-{len(parts)}"
        got = r.get("ETag", "").strip('"')
        if got != want:
            raise RuntimeError(f"{key}: completed ETag {got} != {want}")
        return {"etag": got, "bytes": sum(p["size"] for p in parts), "parts": len(parts)}


    def head(key):
        h = api("head-object", "--bucket", BUCKET, "--key", key)
        return {"bytes": h.get("ContentLength"), "etag": h.get("ETag", "").strip('"'), "metadata": {k.lower(): v for k, v in (h.get("Metadata") or {}).items()}}
    return _ns(locals())


mpu = _Lazy(_lib_mpu)


# ---- range-get: was range_get.py
def cmd_range_get():
    """Download bytes [start, end) of the PR #2 car file from https://ipfs.filebase.io by its CID (Filebase S3 ranged GETs
stall on this object) to <out> in 128 MiB ranged GETs, 8 at a time, each retried on failure and
checked for its exact length. usage: upload.py range-get <car cid> <start> <end> <out>"""
    import concurrent.futures as cf, os, subprocess, sys, time


    key, start, end, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
    STEP = 128 << 20
    with open(out, "wb") as f:
        f.truncate(end - start)


    def one(a):
        b = min(a + STEP, end)
        tmp = f"{out}.{a}"
        for attempt in range(8):
            p = subprocess.run(["curl", "-fsS", "-m", "600", "-r", f"{a}-{b - 1}", "-o", tmp, f"https://ipfs.filebase.io/ipfs/{key}"],
                               capture_output=True, text=True)
            if p.returncode == 0 and os.path.exists(tmp) and os.path.getsize(tmp) == b - a:
                with open(tmp, "rb") as s, open(out, "r+b") as f:
                    f.seek(a - start); f.write(s.read())
                os.remove(tmp)
                return b - a
            time.sleep(10 * (attempt + 1))
        raise SystemExit(f"range {a}-{b} failed: {p.stderr[-300:]}")


    with cf.ThreadPoolExecutor(8) as ex:
        n = sum(ex.map(one, range(start, end, STEP)))
    print(n)


# ---- gap-upload: was gap_upload.py
def cmd_gap_upload():
    """Upload $BEXAR_WORK_DIR/pr2b-tables-car/tables.import.car as one import=car multipart upload. Resumable: the UploadId and
finished parts are kept in STATE, so a restart reuses the same upload. Never aborts. CompleteMultipartUpload is
retried on the same UploadId (up to 8 tries, backoff 5 s doubling to 120 s, 30-min idle read timeout)."""
    import hashlib, json, os, subprocess, sys, time
    from concurrent.futures import ThreadPoolExecutor, as_completed

    SRC = os.path.expandvars("$BEXAR_WORK_DIR/gapfill/gap-incr.car")
    KEY = "atlas/TX/bexar/county/gapfill-archive-baguqeeraov2niad7imguqfblf7jbogtbzyqsmudrrz6spwdfddvn6o4vawda.car"
    PART = 32 << 20
    STATE = "/tmp/gap-archive-upload/state.json"
    TMP = "/tmp/gap-archive-upload/parts"
    os.makedirs(TMP, exist_ok=True)
    log = lambda *a: print(time.strftime("%H:%M:%SZ", time.gmtime()), *a, flush=True)

    size = os.path.getsize(SRC)
    count = -(-size // PART)
    st = json.load(open(STATE)) if os.path.exists(STATE) else {}
    if not st.get("uid"):
        st = {"uid": mpu.create(KEY, "import=car"), "parts": {}}
        json.dump(st, open(STATE, "w"))
    log("upload", st["uid"], "parts", count, "done", len(st["parts"]))


    def one(n):
        path = f"{TMP}/{n}"
        with open(SRC, "rb") as f, open(path, "wb") as o:
            f.seek((n - 1) * PART); o.write(f.read(PART))
        try:
            for attempt in range(5):
                try:
                    return mpu.upload_part(KEY, st["uid"], n, path)
                except RuntimeError as e:
                    log("part", n, "attempt", attempt + 1, str(e)[-200:]); time.sleep(10 * 2 ** attempt)
            raise RuntimeError(f"part {n} failed 5 times")
        finally:
            os.unlink(path)


    todo = [n for n in range(1, count + 1) if str(n) not in st["parts"]]
    with ThreadPoolExecutor(8) as ex:
        for fut in as_completed([ex.submit(one, n) for n in todo]):
            p = fut.result(); st["parts"][str(p["n"])] = p
            json.dump(st, open(STATE + ".tmp", "w")); os.replace(STATE + ".tmp", STATE)
            if len(st["parts"]) % 10 == 0 or len(st["parts"]) == count: log("uploaded", len(st["parts"]), "/", count)

    parts = sorted(st["parts"].values(), key=lambda p: p["n"])
    assert [p["n"] for p in parts] == list(range(1, count + 1)) and sum(p["size"] for p in parts) == size
    doc = json.dumps({"Parts": [{"PartNumber": p["n"], "ETag": '"' + p["etag"] + '"'} for p in parts]})
    want = hashlib.md5(b"".join(bytes.fromhex(p["etag"]) for p in parts)).hexdigest() + f"-{count}"
    wait = 60
    for attempt in range(1, 13):
        log("complete attempt", attempt)
        r = subprocess.run([*mpu.S3, "--cli-read-timeout", "1800", "--cli-connect-timeout", "60", "s3api", "complete-multipart-upload",
                            "--bucket", mpu.BUCKET, "--key", KEY, "--upload-id", st["uid"], "--multipart-upload", doc, "--output", "json"],
                           capture_output=True, text=True, env={**os.environ, "AWS_MAX_ATTEMPTS": "1"})
        out = (r.stdout + r.stderr).replace(mpu.BUCKET, "<bucket>")
        if r.returncode == 0:
            got = json.loads(r.stdout).get("ETag", "").strip('"')
            log("COMPLETED etag", got, "expected", want, "OK" if got == want else "MISMATCH"); sys.exit(0 if got == want else 4)
        log("rc", r.returncode, out.replace("\n", " ")[-400:])
        if "NoSuchUpload" in out and attempt > 1:
            log("NoSuchUpload after an earlier attempt: check HEAD"); sys.exit(5)
        if not any(s in out for s in ("ServiceUnavailable", "InternalError", "SlowDown", "50", "timed out", "Read timeout", "Connection", "aborted", "Bad Gateway", "502")):
            log("FINAL"); sys.exit(2)
        if attempt < 12: time.sleep(wait); wait = min(600, wait * 2)
    log("GAVE_UP"); sys.exit(3)


# ---- readback: was readback.py
def cmd_readback():
    """Hashed readback from https://ipfs.filebase.io of an uploaded archive and its tables.
archive: root (CountyIndex), first and last shard, Seed and County blocks of the first and last property; each block's
sha256 must reproduce its CID (dag-json 0x0129). tables: root (label CountyTables, county_root = archive root) and the
top block of every part (raw 0x55 or dag-pb 0x70). Exit 1 on any mismatch.
usage: upload.py readback <archive root> <tables root>
"""
    import base64, hashlib, json, subprocess, sys, time

    GW = "https://ipfs.filebase.io/ipfs/"
    PREFIX = {"baguqeera": bytes([1, 0xa9, 2, 0x12, 0x20])}


    def get(cid):
        for attempt in range(6):
            p = subprocess.run(["curl", "-fsS", "-m", "300", GW + cid + "?format=raw"], capture_output=True)
            if p.returncode == 0:
                return p.stdout
            time.sleep(20)
        raise SystemExit(f"cannot fetch {cid}: {p.stderr[-200:]}")


    def cid_of(b, code):
        pre = {0x0129: bytes([1, 0xa9, 2, 0x12, 0x20]), 0x55: bytes([1, 0x55, 0x12, 0x20]), 0x70: bytes([1, 0x70, 0x12, 0x20])}[code]
        return "b" + base64.b32encode(pre + hashlib.sha256(b).digest()).decode().lower().rstrip("=")


    def check(cid, code=0x0129):
        b = get(cid)
        got = cid_of(b, code)
        if got != cid:
            raise SystemExit(f"readback mismatch: {cid} hashes to {got}")
        return b


    root, troot = sys.argv[1:3]
    out = []
    idx = json.loads(check(root))
    assert idx["label"] == "CountyIndex"
    out.append(f"archive root {root}: CountyIndex, {idx['properties']} properties, {len(idx['shards'])} shards, hash OK")
    for name, s in (("first", idx["shards"][0]), ("last", idx["shards"][-1])):
        sh = json.loads(check(s["/"]))
        out.append(f"{name} shard {s['/']}: {len(sh['properties'])} properties, hash OK")
        for which, p in (("first", sh["properties"][0]), ("last", sh["properties"][-1])):
            for g, c in p["data_groups"].items():
                check(c["/"])
            out.append(f"  {which} property {p['property_cid']['/']}: {len(p['data_groups'])} data-group roots hash OK")
    t = json.loads(check(troot))
    assert t["label"] == "CountyTables" and t["county_root"]["/"] == root, (t.get("label"), t.get("county_root"))
    n = 0
    for name, v in t["tables"].items():
        for p in v["parts"]:
            c = p["cid"]["/"]
            check(c, 0x70 if c.startswith("bafy") else 0x55)
            n += 1
    out.append(f"tables root {troot}: CountyTables, county_root = archive root, {len(t['tables'])} tables, {n} parts read back by CID, all hash OK")
    print("\n".join(out))


COMMANDS = {
    's3': cmd_s3,
    'range-get': cmd_range_get,
    'gap-upload': cmd_gap_upload,
    'readback': cmd_readback,
}
HELP = {
    's3': '<aws args>: aws with the Filebase endpoint and keys',
    'range-get': '<car cid> <start> <end> <out>: ranged GETs of the PR #2 CAR from the gateway',
    'gap-upload': 'resumable import=car multipart upload of the gap-fill archive CAR',
    'readback': '<archive root> <tables root>: hashed readback from the gateway',
}


def _call(name, *args):
    """Run subcommand <name> in this process with <args> as its command line."""
    saved = sys.argv
    sys.argv = [f"{saved[0]} {name}", *map(str, args)]
    try:
        COMMANDS[name]()
    finally:
        sys.argv = saved


def main():
    """Run one subcommand with the arguments the separate script took: <this file> <subcommand> <args...>."""
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip() + "\n\nsubcommands:", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        for n, f in COMMANDS.items():
            d = (HELP.get(n) or f.__doc__ or "").strip().splitlines()
            print(f"  {n:22s} {d[0] if d else ''}", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        sys.exit(0 if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help") else 2)
    name = sys.argv.pop(1)
    sys.argv[0] = f"{sys.argv[0]} {name}"
    COMMANDS[name]()


if __name__ == "__main__":
    main()
