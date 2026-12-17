#!/usr/bin/env python3
"""Resumable, polite, sequential downloader for public files.
Usage: fetch_list.py <list.tsv: relpath<TAB>url> <out-root> <manifest.jsonl> [--min-free-gb 31]
One worker, >=1.5 s between requests, curl -C - resume, sha256 per file, manifest line per file.
Stops (exit 3) if free disk would drop under --min-free-gb."""
import sys, os, subprocess, hashlib, json, time, shutil, datetime
lst, root, man = sys.argv[1], sys.argv[2], sys.argv[3]
minfree = float(sys.argv[sys.argv.index('--min-free-gb')+1]) if '--min-free-gb' in sys.argv else 31.0
UA = "Mozilla/5.0 (open-data research client)"
done = set()
if os.path.exists(man):
    for l in open(man):
        try: done.add(json.loads(l)["url"])
        except Exception: pass
for line in open(lst):
    line=line.rstrip('\n')
    if not line or line.startswith('#'): continue
    rel, url = line.split('\t')
    if url in done: print("skip", rel, flush=True); continue
    dst = os.path.join(root, rel); os.makedirs(os.path.dirname(dst), exist_ok=True)
    # size check via HEAD
    h = subprocess.run(["curl","-sSI","-L","-A",UA,"-m","60",url],capture_output=True,text=True).stdout
    size=0; lm=None
    for hl in h.splitlines():
        if hl.lower().startswith("content-length:"): size=int(hl.split(":",1)[1].strip())
        if hl.lower().startswith("last-modified:"): lm=hl.split(":",1)[1].strip()
    have = os.path.getsize(dst) if os.path.exists(dst) else 0
    free = shutil.disk_usage(root).free/1e9
    if free - (size-have)/1e9 < minfree:
        print(f"STOP disk: free {free:.1f} GB, need {(size-have)/1e9:.2f} GB for {rel}", flush=True); sys.exit(3)
    time.sleep(1.5)
    for attempt in range(6):
        r = subprocess.run(["curl","-sS","-L","-A",UA,"-C","-","--retry","3","--retry-delay","10","-o",dst,url])
        if os.path.exists(dst) and (size==0 or os.path.getsize(dst)==size): break
        print(f"retry {attempt} {rel} rc={r.returncode}", flush=True); time.sleep(30)
    else:
        print("FAIL", rel, flush=True); continue
    sha = hashlib.sha256()
    with open(dst,'rb') as f:
        for b in iter(lambda: f.read(1<<22), b''): sha.update(b)
    rec = {"relpath": rel, "url": url, "bytes": os.path.getsize(dst), "sha256": sha.hexdigest(), "last_modified": lm,
           "fetched_at": datetime.datetime.now(datetime.timezone.utc).isoformat()}
    with open(man,'a') as m: m.write(json.dumps(rec)+"\n")
    print("ok", json.dumps(rec), flush=True)
