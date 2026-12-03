"""Download every Sanger (DCAD C16) monthly permit report linked from https://sangertexas.org/169/Monthly-Reports.
Raw files -> raw/reports/, manifest -> raw/manifest.jsonl (via ../fetchlib.py; 1.5 s per host). Run: python3 -I harvest.py"""
import json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import fetchlib as F  # noqa: E402

page = open(os.path.join(HERE, "raw", "page-169-Monthly-Reports.html"), encoding="utf-8", errors="replace").read()
links = sorted(set(re.findall(r'href="(/DocumentCenter/View/(\d+)/([^"]+))"[^>]*class="fileType (\w+)"', page)), key=lambda x: int(x[1]))
done = set()
mp = os.path.join(HERE, "raw", "reports", "manifest.jsonl")
if os.path.exists(mp):
    done = {json.loads(l)["url"] for l in open(mp) if json.loads(l)["status"] == 200}
for path, did, slug, ext in links:
    url = "https://sangertexas.org" + path
    if url in done:
        continue
    m, _ = F.save(os.path.join(HERE, "raw", "reports"), url, "DC_%s_%s.%s" % (did, slug, ext), extra={"linkText": slug})
    print(m["status"], m["bytes"], m["file"], flush=True)
