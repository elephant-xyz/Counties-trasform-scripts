import os
"""Wake Tax 'Permit Report' (Internet Archive copies, P18) rows for Cary gap targets: REID -> current PIN and address check,
and the matching Cary permit number in our held Cary files (P17/P18 sizing only; nothing proposed)."""
import json, csv, re, datetime, collections as C
W = os.environ['WAKE_WORK_DIR'] + '/'
rows = [json.loads(l) for l in open(W + 'track-e/gap-v11/cary/work/targets.ndjson')]
V = C.defaultdict(list)
for l in open(W + 'track-e/gap-v9/round2/cary/work/variants.ndjson'):
    v = json.loads(l); V[v['permit']].append(v)
suf = C.defaultdict(set)
for n in V: suf[n[-8:].lstrip('0')].add(n)
att = C.defaultdict(set)
for r in csv.DictReader(open(W + 'track-e/gap-v11/cary/work/v11-attached.csv')): att[r['permit_number']].add(r['property_cid'])
cid2pin = {c['property_cid']: c['pin'] for c in csv.DictReader(open(W + 'track-d/work/county_keys.csv'))}
def cary_num(s, addr):
    m = re.match(r'^000(\d\d)-(\d{8})$', s) or re.match(r'^0000(\d\d)(\d{8})$', s)
    if m: return [f'{m.group(1)}-{m.group(2)}']
    m = re.match(r'^0+(\d{1,8})$', s)
    if m: return sorted(n for n in suf.get(m.group(1), ()) if any(v['addr1'].split()[:2] == addr.upper().split()[:2] for v in V[n]))
    return []
out = []; st = C.Counter(); tgt = C.defaultdict(set)
for x in rows:
    for h in x['other_hits']:
        if not h['src'].startswith('tax_permit_report') or h['how'] not in ('reid_to_current_pin', 'reid'): continue
        addr_ok = any(g['src'] == h['src'] and g['num'] == h['num'] and g['how'] == 'addr_unique_same_pin' for g in x['other_hits'])
        ns = cary_num(h['num'] or '', h.get('addr') or '')
        held = [n for n in ns if n in V]; where = sorted({cid2pin.get(c) for n in held for c in att.get(n, ())})
        try: d = (datetime.date(1899, 12, 30) + datetime.timedelta(days=int(float(h['issue_serial'])))).isoformat()
        except Exception: d = None
        k = (x['segment'], h['corp'], 'addr_agrees' if addr_ok else 'addr_differs', 'cary_permit_held' if held else 'not_in_cary_files', 'attached_elsewhere' if where else 'unattached')
        st[k] += 1; tgt[k].add(x['property_cid'])
        out.append({'property_cid': x['property_cid'], 'pin': x['pin'], 'segment': x['segment'], 'year_built': x['year_built'], 'report': h['src'], 'tax_permit_number': h['num'],
                    'type': h['type'], 'construction': h['construction'], 'issue_date': d, 'corp_limit': h['corp'], 'address_agrees': addr_ok, 'cary_numbers': ns, 'held': held, 'attached_v11_pins': where})
seen = set(); uniq = []
for o in out:
    k = (o['property_cid'], o['tax_permit_number'])
    if k not in seen: seen.add(k); uniq.append(o)
with open(W + 'track-e/gap-v11/cary/work/tax-report-hits.ndjson', 'w') as f:
    for o in uniq: f.write(json.dumps(o) + '\n')
print('rows', len(uniq), 'targets', len({o['property_cid'] for o in uniq}))
for k in sorted(st): print(k, 'targets', len(tgt[k]))
print(C.Counter((o['segment'], o['construction']) for o in uniq).most_common(20))
print(C.Counter(o['issue_date'][:4] for o in uniq if o['issue_date']))
