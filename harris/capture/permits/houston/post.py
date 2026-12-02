"""One POST with a receipt (url, form, time, status, bytes, sha256). Usage: post.py <url> <out-file> k=v ..."""
import sys, json, hashlib, urllib.request, urllib.parse, urllib.error, datetime, time
UA = 'county-permit-research/1.0 (public-records research; one request at a time)'
url, out, *kv = sys.argv[1:]; form = [tuple(x.split('=', 1)) for x in kv]
body = urllib.parse.urlencode(form).encode(); time.sleep(1.5)
try:
    r = urllib.request.urlopen(urllib.request.Request(url, data=body, headers={'User-Agent': UA, 'X-Requested-With': 'XMLHttpRequest'}), timeout=120); st, data = r.status, r.read()
except urllib.error.HTTPError as e: st, data = e.code, e.read()
open(out, 'wb').write(data)
json.dump({'url': url, 'method': 'POST', 'form': form, 'fetched_at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'http_status': st, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest(), 'user_agent': UA}, open(out + '.receipt.json', 'w'), indent=1)
print(st, len(data))
