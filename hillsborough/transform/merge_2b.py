"""Merge Accela record pages fetched on another machine (bundle-2b) into raw/<agency>_accela/detail/.

Accepts the returned zip or an unpacked folder. Only files named <AGENCY>/<number>.html.gz whose number is in
bundle-2b/records.tsv and whose page shows that number are copied; existing pages are kept. Nothing is executed
from the returned files. Usage: merge_2b.py <H> <zip or folder>
"""
import collections, gzip, os, shutil, sys, tempfile, zipfile

H = os.path.abspath(sys.argv[1]); SRC = os.path.abspath(sys.argv[2])
want = {(a, n) for a, n, _ in (l.rstrip("\n").split("\t") for l in list(open(f"{H}/bundle-2b/records.tsv"))[1:])}
DIRS = {"TAMPA": "tampa_accela", "HCFL": "hcfl_accela"}
tmp = None
if zipfile.is_zipfile(SRC):
    tmp = tempfile.mkdtemp(prefix="merge2b-")
    with zipfile.ZipFile(SRC) as z:
        for m in z.namelist():
            if m.endswith(".html.gz") and ".." not in m and not m.startswith("/"):
                z.extract(m, tmp)
    SRC = tmp
c = collections.Counter()
for root, _, files in os.walk(SRC):
    for f in files:
        if not f.endswith(".html.gz"):
            continue
        ag, n = os.path.basename(root), f[:-8]
        if (ag, n) not in want:
            c["not_in_list"] += 1; continue
        p = os.path.join(root, f)
        try:
            ok = n in gzip.open(p, "rt").read().upper()
        except Exception:
            ok = False
        if not ok:
            c["bad_page"] += 1; continue
        dst = f"{H}/raw/{DIRS[ag]}/detail/{n}.html.gz"
        if os.path.exists(dst):
            c["already_here"] += 1; continue
        os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copyfile(p, dst); c["merged_" + ag] += 1
if tmp:
    shutil.rmtree(tmp)
have = sum(os.path.exists(f"{H}/raw/{DIRS[a]}/detail/{n}.html.gz") for a, n in want)
print(dict(c), "| pages held for 2b:", have, "of", len(want))
