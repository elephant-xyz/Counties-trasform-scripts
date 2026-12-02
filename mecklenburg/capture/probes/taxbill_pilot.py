# Measurement-only pilot of the county tax bill search: 25 parcels, bill list + newest bill detail each.
# One request at a time, 1.5 s apart. Nothing is transformed or published.
import re, sys, html, time, json, urllib.request, statistics, os
B = "https://taxbill.co.mecklenburg.nc.us/publicwebaccess/"; UA = "Mozilla/5.0 (compatible; public-data-research)"
W = os.path.join(os.environ['MECKLENBURG_WORK_DIR'], 'probe'); out = os.path.join(W, 'taxbill')
ids = [l.split(' ')[0] for l in open(os.path.join(W, '..', 'base', 'parcels.tsv'))]; ids = [ids[i * len(ids) // 25 + 777] for i in range(25)]
def get(u):
    t = time.time(); r = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": UA}), timeout=60); b = r.read().decode('utf-8', 'ignore'); return r.status, b, time.time() - t
txt = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()
lat = []; res = []; fields = {}
for p in ids:
    st, b, dt = get(B + "BillSearchResults.aspx?ParcelNum=" + p); lat.append(dt); time.sleep(1.5)
    open(os.path.join(out, p + '-list.html'), 'w').write(b)
    bills = re.findall(r"BillDetails\.aspx\?BillPk=(\d+)'>([^<]+)<", b); pages = re.search(r'\[Page (\d+) of (\d+)\]', b)
    years = sorted({int(n.split('-')[1]) for _, n in bills if re.match(r'\d+-\d{4}-', n)})
    row = {"parcel": p, "status": st, "bills_on_page": len(bills), "pages": pages.group(2) if pages else None, "years": years, "captcha": 'captcha' in b.lower()}
    if bills:
        pk = max(bills, key=lambda x: x[1].split('-')[1])[0]
        st2, d, dt2 = get(B + "BillDetails.aspx?BillPk=" + pk); lat.append(dt2); time.sleep(1.5)
        open(os.path.join(out, p + '-detail.html'), 'w').write(d)
        x = txt(re.sub(r'<script.*?</script>|<style.*?</style>', '', d, flags=re.S))
        for k in ['Real Value', 'Assessed', 'Taxable', 'Total Billed', 'Tax Amount', 'Exemption', 'Deferr', 'Rate', 'Interest', 'Paid', 'Current Due', 'Land', 'Building', 'Net Value', 'Due Date', 'Bill Status', 'District', 'Fee']:
            if re.search(k, x, re.I): fields[k] = fields.get(k, 0) + 1
        row["detail_status"] = st2; row["detail_bytes"] = len(d)
    res.append(row)
json.dump({"parcels": res, "fields_seen_in_detail": fields, "requests": len(lat), "latency_p50": round(statistics.median(lat), 2), "latency_p95": round(sorted(lat)[int(len(lat) * .95) - 1], 2), "failures": sum(1 for r in res if r['status'] != 200)}, open(os.path.join(out, 'pilot.json'), 'w'), indent=1)
print(json.dumps({"requests": len(lat), "p50": round(statistics.median(lat), 2), "p95": round(sorted(lat)[int(len(lat) * .95) - 1], 2), "with_bills": sum(1 for r in res if r['bills_on_page']), "bills_per_parcel": [r['bills_on_page'] for r in res], "pages": [r['pages'] for r in res], "year_min_max": [(r['years'][0], r['years'][-1]) if r['years'] else None for r in res][:8], "captcha": any(r['captcha'] for r in res), "fields": fields}))
