# Offline: harvest pages that are a single-permit detail page (prefix matched exactly one permit; harvest recorded 0 rows).
import sys, json, gzip, re, os, collections
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'capture')); import webpermit as wp
W = os.environ['MECKLENBURG_WORK_DIR']; OUT = W + '/work/sweep/a2'
zero = [json.loads(l) for l in open(W + '/capture/webpermit-listing/manifest.ndjson')]
zero = [d for d in zero if d['rows'] == 0 and d['bytes'] > 18000]
st = collections.Counter(); out = []
for d in zero:
    p = gzip.open(f"{W}/capture/webpermit-listing/pages/{d['prefix']}.html.gz").read().decode('utf-8', 'ignore'); t = wp.text(p)
    title = re.search(r'WebPermit \(B\) - ([^-]+?) -->', t); title = title.group(1).strip() if title else ''
    m = re.search(r'Permit # ([A-Z]\d{7})', t); pc = re.search(r'Parcel # (\d{8})\b', t)
    ad = re.search(r'Property Address (.*?) (?:Parcel #|Tax Jurisdiction|Lot )', t); iss = re.search(r'Issue Date (\d{2}/\d{2}/\d{4})', t)
    st['pages'] += 1; st['title:' + title] += 1
    if not m: st['no_permit_number'] += 1; continue
    if not m.group(1).startswith(d['prefix']): st['permit_not_matching_prefix'] += 1; continue
    out.append({'permit': m.group(1), 'prefix': d['prefix'], 'title': title, 'parcel': pc.group(1) if pc else None, 'address': ad.group(1).strip() if ad else None, 'issue': iss.group(1) if iss else None})
    st['with_parcel' if pc else 'no_parcel'] += 1; st['with_issue_date' if iss else 'no_issue_date'] += 1
json.dump(out, open(OUT + '/single-hits.json', 'w')); print(json.dumps(st, indent=0))
