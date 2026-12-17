#!/usr/bin/env python3
"""Verify archive + tables roots on ipfs.filebase.io by sha256 of the served root block; write summaries."""
import base64, datetime, hashlib, json, os, sys, time, urllib.request
P = os.path.expanduser("~/oracle-runtime/data/publish/clark/out/clark-property_improvement")
car = json.load(open(P + "-hash.json"))["car"]["root"]; tab = json.load(open(P + "-tables-export.json"))["root"]
def dig(c):
    s = c[1:].upper(); s += "=" * (-len(s) % 8); return base64.b32decode(s)[-32:]
for attempt in range(20):
    try:
        ok = all(hashlib.sha256(urllib.request.urlopen(f"https://ipfs.filebase.io/ipfs/{c}?format=raw", timeout=120).read()).digest() == dig(c) for c in (car, tab))
    except Exception as e:
        ok = False; print("readback retry:", e)
    if ok: break
    time.sleep(30)
if not ok: sys.exit("STOP: roots not served with matching digests yet")
t = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
json.dump({"method": "filebase-s3-import-car", "root": tab, "countyRoot": car, "uploadedAt": t, "note": "verified by gateway sha256"}, open(P + "-tables-upload.json", "w"))
json.dump({"archiveRoot": car, "tablesRoot": tab, "verifiedAt": t, "gateways": "https://ipfs.filebase.io (sha256 match)"}, open(P + "-readback.json", "w"))
print("DONE: both roots served with matching digests")
