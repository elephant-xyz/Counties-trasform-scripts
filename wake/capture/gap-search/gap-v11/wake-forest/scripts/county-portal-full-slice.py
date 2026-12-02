"""Read-only: from the held Wake County portal full-search pages, keep rows that could touch Wake Forest (ZIP 27587, 'WAKE FOREST' in the
address, or MainParcel in the v11 Wake Forest gap PINs). No request is made."""
import gzip, json, csv, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from norm import norm, kloose
from pathlib import Path
ROOT = Path(os.environ['WAKE_WORK_DIR']) / '.'; P = ROOT/'track-b/energov/full-run/client/pages'
OUT = ROOT/'track-e/gap-v11/wake-forest/work/county-portal-full-wf-rows.ndjson'
T = list(csv.DictReader(open(ROOT/'track-e/gap-v11/wake-forest-no-permit.csv'))); pins = {r['pin'] for r in T}
keys = {kloose(norm(r['address'])) for r in T if norm(r['address'])}
n = k = 0; seen = set(); bad = []
with open(OUT, 'w') as o:
    for f in sorted(os.listdir(P)):
        try: d = json.load(gzip.open(P/f))
        except Exception: bad.append(f); continue
        for r in (d.get('Result') or {}).get('EntityResults') or []:
            n += 1; ad = r.get('Address') or {}; txt = (r.get('AddressDisplay') or ad.get('FullAddress') or '').upper()
            z = (ad.get('PostalCode') or '')[:5]; pin = (r.get('MainParcel') or '').strip()
            nn = norm(txt)
            if z == '27587' or 'WAKE FOREST' in txt or pin in pins or (nn and kloose(nn) in keys):
                key = (r.get('CaseNumber'), r.get('CaseId'))
                if key in seen: continue
                seen.add(key); k += 1
                r['_query'] = {'page_file': 'track-b/energov/full-run/client/pages/' + f}; o.write(json.dumps(dict(r, _page=f)) + '\n'); continue
                o.write(json.dumps({'page': f, 'CaseNumber': r.get('CaseNumber'), 'CaseId': r.get('CaseId'), 'CaseType': r.get('CaseType'), 'CaseStatus': r.get('CaseStatus'), 'MainParcel': pin, 'AddressDisplay': r.get('AddressDisplay') or ad.get('FullAddress'), 'PostalCode': z, 'ApplyDate': r.get('ApplyDate'), 'IssueDate': r.get('IssueDate')}) + '\n')
print(json.dumps({'rows_read': n, 'kept': k, 'unreadable_pages': len(bad), 'unreadable_examples': bad[:5]}))
