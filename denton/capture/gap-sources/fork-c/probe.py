"""probe.py <city> <url> [name] [grep-regex] : fetch via fetchlib into gap-sources/<city>/raw-v2, print status + matches."""
import os, re, sys, html
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import fetchlib as F
city, url = sys.argv[1], sys.argv[2]
name = sys.argv[3] if len(sys.argv) > 3 and sys.argv[3] != "-" else None
pat = sys.argv[4] if len(sys.argv) > 4 else None
m, b = F.save(os.path.join(os.path.dirname(HERE), city, "raw-v2"), url, name)
print(m["status"], m["bytes"], m["contentType"], m["file"], m["finalUrl"][:120])
t = b.decode("utf-8", "replace")
if pat:
    seen = set()
    for x in re.finditer(pat, t, re.I | re.S):
        s = html.unescape(x.group(0))[:220].replace("\n", " ")
        if s not in seen:
            seen.add(s); print("  ", s)
        if len(seen) > 60: break
