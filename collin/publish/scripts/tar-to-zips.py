"""Stream chunk archives (tar.gz holding out/<propid>/<file>.json) into one ZIP per
property, without extracting loose files. Files sit at the ZIP root, as hash expects.

Usage: python3 -I tar-to-zips.py <out-dir> <manifest.json> <archive.tar.gz> [...]
Skips a property whose ZIP already exists (resumable); refuses duplicate propids.
"""
import json, os, sys, tarfile, zipfile, shutil

out_dir, manifest_path, archives = sys.argv[1], sys.argv[2], sys.argv[3:]
os.makedirs(out_dir, exist_ok=True)
manifest = json.load(open(manifest_path)) if os.path.exists(manifest_path) else {"archives": {}, "properties": 0}
FIXED_TIME = (2026, 11, 26, 0, 0, 0)

def flush(pid, files):
    if pid is None:
        return 0
    target = os.path.join(out_dir, f"{pid}.zip")
    if os.path.exists(target):
        return 1
    tmp = target + ".tmp"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for name in sorted(files):
            info = zipfile.ZipInfo(name, FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(info, files[name])
    os.replace(tmp, target)
    return 1

for arc in archives:
    key = os.path.basename(arc)
    if manifest["archives"].get(key, {}).get("done"):
        continue
    pid, files, count, seen = None, {}, 0, set()
    with tarfile.open(arc, "r|gz") as t:
        for m in t:
            if not m.isfile():
                continue
            parts = m.name.lstrip("./").split("/")
            if len(parts) != 3 or parts[0] != "out" or not parts[2].endswith(".json") or parts[2].startswith("._"):  # skip macOS AppleDouble entries
                continue
            p = parts[1]
            if p != pid:
                if pid in seen:
                    raise SystemExit(f"non-contiguous property {pid} in {key}")
                count += flush(pid, files)
                if pid is not None:
                    seen.add(pid)
                pid, files = p, {}
            files[parts[2]] = t.extractfile(m).read()
        count += flush(pid, files)
    manifest["archives"][key] = {"done": True, "properties": count}
    manifest["properties"] = sum(a["properties"] for a in manifest["archives"].values())
    json.dump(manifest, open(manifest_path + ".tmp", "w"), indent=1)
    os.replace(manifest_path + ".tmp", manifest_path)
    print(json.dumps({"archive": key, "properties": count, "total": manifest["properties"]}), flush=True)
