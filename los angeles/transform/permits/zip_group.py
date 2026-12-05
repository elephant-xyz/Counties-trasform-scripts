#!/usr/bin/env python3
"""Zip each <group>/<ain>/data/*.json as <out>/<ain>.zip (data/ prefix, fixed timestamps). Resumable.
usage: zip_group.py <group dir> <out dir> [workers]"""
import os, sys, zipfile
from multiprocessing import Pool
src, out = sys.argv[1:3]
workers = int(sys.argv[3]) if len(sys.argv) > 3 else 8

def one(ain):
    dst = os.path.join(out, ain + ".zip")
    if os.path.exists(dst):
        return 0
    d = os.path.join(src, ain, "data")
    tmp = os.path.join(out, "." + ain + ".tmp")
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(os.listdir(d)):
            info = zipfile.ZipInfo("data/" + f, (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            with open(os.path.join(d, f), "rb") as h:
                z.writestr(info, h.read())
    os.replace(tmp, dst)
    return 1

if __name__ == "__main__":
    os.makedirs(out, exist_ok=True)
    ains = sorted(os.listdir(src))
    with Pool(workers) as p:
        n = sum(p.imap_unordered(one, ains, chunksize=500))
    print(f"zipped {n} of {len(ains)}", flush=True)
