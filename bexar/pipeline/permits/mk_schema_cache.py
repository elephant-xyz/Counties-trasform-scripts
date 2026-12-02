"""Build a schema cache for a lexicon manifest: copy an existing cache, add the manifest, fetch every
referenced schema CID that is missing (pinata, then filebase, ipfs.io), and CID-verify every file.
Usage: python3 -I mk_schema_cache.py <base-cache> <manifest.json> <out-dir>"""
import base64, hashlib, json, os, shutil, sys, time, urllib.request

base, manifest, out = sys.argv[1:4]
GW = ["https://gateway.pinata.cloud", "https://ipfs.filebase.io", "https://ipfs.io"]


def ok(cid, data):
    raw = base64.b32decode(cid[1:].upper() + "=" * (-len(cid[1:]) % 8))
    return raw[:4] == b"\x01\x55\x12\x20" and raw[4:] == hashlib.sha256(data).digest()


def fetch(cid):
    for _ in range(4):
        for g in GW:
            try:
                d = urllib.request.urlopen(f"{g}/ipfs/{cid}", timeout=40).read()
                if ok(cid, d):
                    return d
            except Exception as e:
                print("  ", g, cid, e, file=sys.stderr)
        time.sleep(10)
    raise SystemExit(f"cannot fetch {cid}")


def refs(x):
    if isinstance(x, dict):
        for k, v in x.items():
            if k in ("cid", "ipfsCid") and isinstance(v, str) and v.startswith("bafkrei"):
                yield v
            else:
                yield from refs(v)
    elif isinstance(x, list):
        for v in x:
            yield from refs(v)


if os.path.exists(out):
    raise SystemExit(f"{out} exists")
shutil.copytree(base, out, copy_function=shutil.copyfile)
os.chmod(out, 0o755)
shutil.copyfile(manifest, os.path.join(out, "manifest.json"))
todo = list(refs(json.load(open(manifest))))
seen, added = set(), []
while todo:
    c = todo.pop()
    if c in seen:
        continue
    seen.add(c)
    p = os.path.join(out, c + ".json")
    if not os.path.exists(p):
        open(p, "wb").write(fetch(c))
        added.append(c)
    d = open(p, "rb").read()
    if not ok(c, d):
        raise SystemExit(f"bad hash {c}")
    todo.extend(refs(json.loads(d)))
for f in os.listdir(out):
    if f.startswith("baf") and not ok(f[:-5], open(os.path.join(out, f), "rb").read()):
        raise SystemExit(f"bad hash {f}")
print(json.dumps({"out": out, "reachable": len(seen), "added": added, "files": len(os.listdir(out)),
                  "manifest_sha256": hashlib.sha256(open(manifest, "rb").read()).hexdigest()}))
