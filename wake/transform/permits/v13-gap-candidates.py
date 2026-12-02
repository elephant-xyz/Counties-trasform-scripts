#!/usr/bin/env python3
"""v13: D42 (Holly Springs archived deleted-month workbooks, 196 properties) and D43 (Cary monthly reports Jul-Dec 2013, 44 properties)
from track-e/gap-v12/<town>/candidates.ndjson -> premapped candidate files (same mapping as v12-cary-reports.py / v10 etype).
P45 (Cary 1999 application-tracking page, no permit numbers) is NOT included (open decision).
Output: v13/candidates-hs_d42.ndjson, v13/candidates-cary_d43.ndjson, v13/gap-candidates-report.json"""
import json, re, datetime, collections as C
from urllib.parse import quote as _q
from pathlib import Path
TB = Path(__file__).resolve().parent.parent; G = TB.parent / 'track-e/gap-v12'; OUT = TB / 'v13'; OUT.mkdir(exist_ok=True)
src = (TB / 'scripts/v10-candidates.py').read_text(); ns = {'re': re}; i = src.index('ESKIP = re.compile'); j = src.index('SITES = {', i); exec(src[i:j], ns); etype = ns['etype']
def lexurl(u):
    m = re.match(r'^https?://web\.archive\.org/web/(\d+)id_/(?:https?://)?(.*)$', u)
    if not m: return u
    ts, rest = m.groups(); host, _, path = rest.partition('/')
    return f"https://web.archive.org/web/{ts}id_/{host.split(':')[0]}{_q('/' + path, safe='/#._%-')}"
def iso(s):
    m = re.fullmatch(r'(\d{1,2})/(\d{1,2})/(\d{2,4})', (s or '').strip())
    if not m: return s if re.fullmatch(r'\d{4}-\d{2}-\d{2}', s or '') else None
    y = int(m.group(3)); y = y + (1900 if y > 30 else 2000) if y < 100 else y
    return f'{y}-{int(m.group(1)):02d}-{int(m.group(2)):02d}'
ACT = {'NEW': 'New', 'ADDITION': 'Addition', 'ALTERATION': 'Alteration', 'REPAIR': 'Repair', 'REPLACEMENT': 'Replacement', 'DEMOLITION': 'Remove'}
rep = {}
hs, t = [], C.Counter()
for l in open(G / 'holly-springs/candidates.ndjson'):
    c = json.loads(l)
    if c.get('already_in_v12_number'): t['already_in_v12'] += 1; continue
    typ, act = etype(' '.join(x for x in (c.get('permit_application_type'), c.get('permit_type'), c.get('description')) if x))
    act = ACT.get((c.get('work_class') or '').upper(), act)
    ser = c.get('date_issued_excel_serial'); issued = (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(ser))).isoformat() if ser else None
    hs.append({'number': c['number'], 'pin': c['pin'], 'method': f"{c.get('link_method') or 'pin_in_source'} — Holly Springs archived Permits Issued workbook {c.get('file_month')} (D42)",
               'type': typ, 'action': act, 'status': 'Permitted', 'issued': issued, 'request': {'method': 'GET', 'url': lexurl(c['source_request']['url'])}})
    t['written'] += 1
rep['hs_d42'] = {'counts': dict(t), 'properties': len({x['pin'] for x in hs})}
cy, t = [], C.Counter()
for l in open(G / 'cary/candidates.ndjson'):
    c = json.loads(l)
    if c.get('source') != 'cary-archived-monthly-permits-issued-2013h2': t['P45_not_included'] += 1; continue
    if not c.get('permit_number'): t['no_number'] += 1; continue
    k = (c.get('report_kind') or '').lower()
    if k in ('sf', 'mf'): typ, act = 'ResidentialConstruction', 'New'
    else:
        typ, act = etype(c.get('description'))
        if (typ, act) == ('GeneralBuilding', None): act = 'Alteration'
    cy.append({'number': c['permit_number'], 'pin': c['pin'], 'method': f"{c.get('link_method')} — Cary archived monthly Permits Issued report Jul–Dec 2013 (D43)",
               'type': typ, 'action': act, 'status': 'Permitted', 'applied': iso(c.get('application_date')), 'issued': iso(c.get('issue_date')),
               'request': {'method': 'GET', 'url': lexurl(c['source_http_request']['url'])}})
    t['written'] += 1
rep['cary_d43'] = {'counts': dict(t), 'properties': len({x['pin'] for x in cy})}
for n, rows in (('hs_d42', hs), ('cary_d43', cy)):
    with open(OUT / f'candidates-{n}.ndjson', 'w') as f:
        for x in rows: f.write(json.dumps(x) + '\n')
json.dump(rep, open(OUT / 'gap-candidates-report.json', 'w'), indent=1); print(json.dumps(rep, indent=1))
