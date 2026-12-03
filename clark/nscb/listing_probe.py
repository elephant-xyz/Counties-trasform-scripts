import requests, re, sys, hashlib, time, json, os, datetime
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
OUT = os.path.expanduser('~/oracle-runtime/data/artifacts/licenses/clark/nscb/listing-probe'); os.makedirs(OUT, exist_ok=True)
U = 'https://app.nvcontractorsboard.com/Clients/nvscb/Public/ContractorListing/ListingSearch.aspx'
s = requests.Session(); s.headers['User-Agent'] = UA
r = s.get(U, timeout=60)
def hidden(t): return dict(re.findall(r'<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"', t))
form = hidden(r.text); form.update({'ctl00$ContentPlaceHolder1$County': sys.argv[1], 'ctl00$ContentPlaceHolder1$App': sys.argv[2], 'ctl00$ContentPlaceHolder1$btnSearch': 'Search'})
time.sleep(2); t0 = time.time()
r2 = s.post(U, data=form, timeout=300, allow_redirects=True)
b = r2.content
fn = f'{OUT}/listing-{sys.argv[1]}-{sys.argv[2]}.html'; open(fn, 'wb').write(b)
print(json.dumps({'url': r2.url, 'status': r2.status_code, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(), 'elapsed': round(time.time()-t0,1), 'history': [h.status_code for h in r2.history], 'ctype': r2.headers.get('content-type'), 'fetchedAt': datetime.datetime.utcnow().isoformat()+'Z'}))
