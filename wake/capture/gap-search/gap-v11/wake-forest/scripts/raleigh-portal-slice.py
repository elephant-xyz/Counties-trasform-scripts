"""Read-only: from the held Raleigh city portal pages, keep rows that could touch Wake Forest (ZIP 27587, 'WAKE FOREST' in the
address, or MainParcel in the v11 Wake Forest gap PINs). No request is made."""
import gzip, json, csv, sys, os
from pathlib import Path
ROOT = Path(os.environ['WAKE_WORK_DIR']) / '.'; P = ROOT/'track-b/energov-raleigh/full-run/client/pages'
OUT = ROOT/'track-e/gap-v11/wake-forest/work/raleigh-portal-wf-rows.ndjson'
pins = {r['pin'] for r in csv.DictReader(open(ROOT/'track-e/gap-v11/wake-forest-no-permit.csv'))}
n = k = 0; seen = set()
with open(OUT, 'w') as o:
    for f in sorted(os.listdir(P)):
        d = json.load(gzip.open(P/f))
        for r in (d.get('Result') or {}).get('EntityResults') or []:
            n += 1; ad = r.get('Address') or {}; txt = (r.get('AddressDisplay') or ad.get('FullAddress') or '').upper()
            z = (ad.get('PostalCode') or '')[:5]; pin = (r.get('MainParcel') or '').strip()
            if z == '27587' or 'WAKE FOREST' in txt or pin in pins:
                key = (r.get('CaseNumber'), r.get('CaseId'))
                if key in seen: continue
                seen.add(key); k += 1
                o.write(json.dumps({'page': f, 'CaseNumber': r.get('CaseNumber'), 'CaseId': r.get('CaseId'), 'CaseType': r.get('CaseType'), 'CaseStatus': r.get('CaseStatus'), 'MainParcel': pin, 'AddressDisplay': r.get('AddressDisplay') or ad.get('FullAddress'), 'PostalCode': z, 'ApplyDate': r.get('ApplyDate'), 'IssueDate': r.get('IssueDate')}) + '\n')
print(json.dumps({'rows_read': n, 'kept': k}))
