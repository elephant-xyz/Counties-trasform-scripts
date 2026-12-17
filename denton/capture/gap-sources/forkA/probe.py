import json, os, sys, urllib.parse
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
import fetchlib as F
GS = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# args: city name url
city, name, url = sys.argv[1], sys.argv[2], sys.argv[3]
m, b = F.save(os.path.join(GS, city, "raw-v2"), url, name)
print(m["status"], m["bytes"], url)
sys.stdout.write(b[:int(sys.argv[4]) if len(sys.argv) > 4 else 3000].decode("utf-8", "replace"))
