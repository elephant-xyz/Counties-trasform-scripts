"""Publish 2c (permits v5 = live permits v4 + County old-site permits): ID-survival check against live v4, then upload archive (DAG), tables and
single-file CAR for each group, one big upload at a time, each read back through the public gateway.
A stuck elephant-cli upload (no CPU, no network) is stopped once its read-back passes.
Stops at the first failed check. Writes hillsborough/publish-v6.json and the final Atlas page."""
import base64, csv, glob, json, os, random, subprocess, sys, time
import pyarrow.parquet as pq

H = os.path.abspath(sys.argv[1]); os.chdir(H)
GW = "https://ipfs.filebase.io/ipfs/"
CLI = os.environ.get("ELEPHANT_CLI", "elephant-cli")
HERE = os.path.dirname(os.path.abspath(__file__))
LOG = open(f"{H}/publish-v6.log", "a")
RESULT = {}


def log(*a):
    msg = time.strftime("%H:%M:%S ") + " ".join(str(x) for x in a)
    print(msg, file=LOG, flush=True)


def fail(msg):
    log("STOP:", msg); json.dump(RESULT, open(f"{H}/publish-v6.json", "w"), indent=1); sys.exit(1)


def env():
    e = dict(os.environ)
    path = os.environ["FILEBASE_ENV_FILE"]  # file holding FILEBASE_ACCESS_KEY, FILEBASE_SECRET_KEY, FILEBASE_BUCKET; never commit it
    for line in open(path):
        if "=" in line and not line.startswith("#"):
            k, v = line.strip().split("=", 1); e[k] = v
    return e


def wait_for(path, text, chain_log_checks):
    while True:
        if os.path.exists(path) and text in open(path).read():
            return
        for p, bad in chain_log_checks:
            if os.path.exists(p) and bad in open(p).read():
                fail(f"{p} reports {bad}")
        time.sleep(30)


def head(url, timeout=120):
    r = subprocess.run(["curl", "-s", "-m", str(timeout), "-o", "/dev/null", "-w", "%{http_code} %{size_download}", url], capture_output=True, text=True)
    return r.stdout.strip()


def survival(old_dir, new_tables, names):
    missing = 0
    for t in names:
        old = glob.glob(f"{old_dir}/{t}.parquet") or glob.glob(f"{old_dir}/{t}/*.parquet")
        new = glob.glob(f"{new_tables}/{t}/*.parquet")
        if not old or not new:
            fail(f"table {t} missing old={bool(old)} new={bool(new)}")
        ot = pq.read_table(old[0]); col = "cid" if "cid" in ot.column_names else "relationship_cid"
        oc = set(ot.column(col).to_pylist())
        nc = set()
        for f in new:
            nc |= set(pq.read_table(f, columns=[col]).column(0).to_pylist())
        missing += len(oc - nc)
    return missing


def cpu_net(pid):
    try:
        cpu = float(subprocess.run(["ps", "-o", "pcpu=", "-p", str(pid)], capture_output=True, text=True).stdout.strip() or 0)
        out = subprocess.run(["nettop", "-P", "-L", "1", "-p", str(pid)], capture_output=True, text=True).stdout.strip().splitlines()
        b = int(out[-1].split(",")[5]) if len(out) > 1 else 0
        return cpu, b
    except Exception:
        return 0.0, 0


def dag_upload(path, readback_ok, label):
    """Run elephant-cli upload; return when it exits OK, or when it is idle and readback_ok() passes."""
    p = subprocess.Popen([CLI, "upload", path, "--api", "https://rpc.filebase.io", "--timeout", "1800",
                          "--output-json", f"{path}.upload.json"], env=env(), stdout=open(f"{path}.upload.log", "w"), stderr=subprocess.STDOUT)
    last, idle = -1, 0
    while p.poll() is None:
        time.sleep(60)
        cpu, b = cpu_net(p.pid)
        idle = idle + 1 if (cpu < 1 and b == last) else 0
        last = b
        if idle >= 3 and readback_ok():
            p.terminate(); log(label, "upload idle after transfer; read back OK; stopped tool"); return True
    if p.returncode != 0:
        log(label, "upload exited", p.returncode, open(f"{path}.upload.log").read()[-300:])
        return readback_ok()
    return readback_ok()


def car_index_sample(car, n=40):
    sys.path.insert(0, HERE)
    from carindex import index
    cids = [c for c, _, _, _ in index(car)]
    random.seed(11)
    return cids[0], random.sample(cids, n) + cids[-5:]


def blocks_ok(cids):
    return all(head(f"{GW}{c}?format=raw", 60).startswith("200") for c in cids)


def tables_ok(root):
    try:
        d = json.loads(subprocess.run(["curl", "-s", "-m", "120", f"{GW}{root}?format=dag-json"], capture_output=True, text=True).stdout)
    except Exception:
        return False
    for t in d["tables"].values():
        for part in t["parts"]:
            if head(f"{GW}{part['cid']['/']}", 900) != f"200 {part['bytes']}":
                return False
    return True


def single_file(car, key):
    e = env()
    e.update(AWS_ACCESS_KEY_ID=e["FILEBASE_ACCESS_KEY"], AWS_SECRET_ACCESS_KEY=e["FILEBASE_SECRET_KEY"], AWS_DEFAULT_REGION=e.get("FILEBASE_REGION", "us-east-1"))
    ep = e["FILEBASE_ENDPOINT"]; ep = ep if ep.startswith("http") else "https://" + ep
    r = subprocess.run(["aws", "s3", "cp", car, f"s3://{e['FILEBASE_BUCKET']}/{key}", "--endpoint-url", ep, "--only-show-errors"], env=e, capture_output=True, text=True)
    if r.returncode != 0:
        fail(f"s3 cp {key}: {r.stderr[-300:]}")
    h = subprocess.run(["aws", "s3api", "head-object", "--bucket", e["FILEBASE_BUCKET"], "--key", key, "--endpoint-url", ep,
                        "--query", "Metadata.Cid", "--output", "text"], env=e, capture_output=True, text=True).stdout.strip()
    A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"; n = 0
    for ch in h:
        n = n * 58 + A.index(ch)
    v1 = "b" + base64.b32encode(bytes([1, 0x70]) + n.to_bytes(34, "big")).decode().lower().rstrip("=")
    size = os.path.getsize(car)
    got = head(f"{GW}{v1}", 10800)
    if got != f"200 {size}":
        fail(f"single file {key} read back {got}, want 200 {size}")
    return v1


def full_tables_import(tables_dir, car, troot, label):
    """Filebase dag/import refuses an incomplete DAG (since about 2026-11-30): send the tables root block together with
    every part block and the archive's blocks in one complete CAR."""
    full = tables_dir.rstrip("/") + "-full"
    subprocess.run(["rm", "-rf", full])
    # The part files must be on Filebase first: tables_full_car.py reads them back from the gateway. elephant-cli
    # uploads them and then fails at dag/import (incomplete DAG); that failure is expected here.
    subprocess.run([CLI, "upload", tables_dir, "--api", "https://rpc.filebase.io", "--timeout", "1800"], env=env(),
                   stdout=open(f"{tables_dir.rstrip('/')}.parts-upload.log", "w"), stderr=subprocess.STDOUT)
    r = subprocess.run([sys.executable, f"{HERE}/tables_full_car.py", tables_dir, full, GW.rsplit("/ipfs/", 1)[0]], capture_output=True, text=True)
    if r.returncode != 0:
        log(label, "complete tables CAR failed", r.stdout[-200:], r.stderr[-200:]); return False
    with open(car, "rb") as f, open(f"{full}/tables.car", "ab") as o:
        b = f.read(64); n = s = i = 0
        while True:
            x = b[i]; i += 1; n |= (x & 0x7F) << s; s += 7
            if x < 0x80:
                break
        f.seek(i + n)
        while True:
            chunk = f.read(16 << 20)
            if not chunk:
                break
            o.write(chunk)
    r = subprocess.run([sys.executable, f"{HERE}/dag_import.py", H, f"{full}/tables.car"], capture_output=True, text=True)
    log(label, "tables dag/import", r.stdout.strip()[:200])
    return tables_ok(troot)


def publish(label, pack, tables, car, survival_args, key_prefix):
    root = json.load(open(f"{pack}/tables-export.json"))
    troot = root.get("root") or root.get("tables_root") or root.get("tables")
    missing = survival(*survival_args)
    log(label, "published IDs missing:", missing)
    if missing:
        fail(f"{label}: {missing} published IDs missing")
    _, sample = car_index_sample(car)
    first = root["countyRoot"]
    log(label, "archive root", first)
    if os.environ.get("SKIP_ARCHIVE_" + label.upper()) == first:
        log(label, "archive already confirmed earlier, re-checking read back")
        if not blocks_ok([first] + sample):
            fail(f"{label} archive re-check failed")
    elif not dag_upload(car, lambda: blocks_ok([first] + sample), f"{label} archive"):
        fail(f"{label} archive read back failed")
    log(label, "archive on Filebase")
    ok = False
    for wait in [0, 15, 30, 60]:
        if wait:
            log(label, f"tables retry in {wait} min"); time.sleep(wait * 60)
        if tables_ok(troot) or full_tables_import(tables, car, troot, label):
            ok = True; break
    if not ok:
        fail(f"{label} tables read back failed after retries at 15, 30, 60 min")
    log(label, "tables on Filebase", troot)
    carcid = single_file(car, f"car/{key_prefix}-{first}.car")
    log(label, "single file on Filebase", carcid)
    RESULT[label] = {"cid": first, "tables": troot, "car": carcid}
    json.dump(RESULT, open(f"{H}/publish-v6.json", "w"), indent=1)



# Permits v4: live permits v3 unchanged + County old-site permits fetched so far.
B = os.environ.get("PERMITS_BUILD", "full-v5")  # this build folder
publish("property_improvement", f"{B}/pack", f"{B}/tables", f"{B}/pack/hillsborough-property_improvement.car",
        (os.environ.get("PREVIOUS_TABLES", "full-v4/tables"), f"{B}/tables", ["property_improvement", "property", "parcel", "address"]),
        "FL-hillsborough-property_improvement-" + os.environ.get("PERMITS_VERSION", "v5"))
page = json.load(open(os.environ.get("ATLAS_PAGE", "atlas-page-v4.json")))  # the live Atlas county page
for g, v in RESULT.items():
    page["groups"][g]["cid"] = v["cid"]; page["groups"][g]["tables"] = v["tables"]; page["groups"][g]["car"] = v["car"]
open(f"{B}/hillsborough.json", "w").write(json.dumps(page, indent=2) + "\n")
log("DONE page written", json.dumps(RESULT))
