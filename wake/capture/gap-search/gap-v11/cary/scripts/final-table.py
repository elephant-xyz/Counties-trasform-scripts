import os
import json, collections as C
WK = os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v11/cary/'
rows = [json.loads(l) for l in open(WK + 'work/targets.ndjson')]
cand = C.defaultdict(set)
for l in open(WK + 'candidates.ndjson'):
    o = json.loads(l); cand[o['property_cid']].add(o['tier'] + ('/' + o['decision'] if o.get('decision') else ''))
notp = C.defaultdict(set)
for l in open(WK + 'work/not-proposed.ndjson'):
    o = json.loads(l); notp[o['property_cid']].add(o['not_proposed_because'][:30])
tax = C.defaultdict(list)
for l in open(WK + 'work/tax-report-hits.ndjson'):
    o = json.loads(l); tax[o['property_cid']].append(o)
def final(x):
    c = x['property_cid']
    if c in cand: return sorted(cand[c])[0].split('/')[0] + ('_D31' if any('D31' in t for t in cand[c]) else '_D32' if any('D32' in t for t in cand[c]) else '')
    if c in notp: return 'not_proposed_' + ('pin_conflict' if any(t.startswith('source PIN') for t in notp[c]) else 'mixed_points')
    r = x['reason']
    if r == 'candidate_existing_rule': return 'not_proposed_other'
    return r
F = C.Counter(); TX = C.Counter()
for x in rows:
    f = final(x); F[(x['segment'], f)] += 1
    if tax[x['property_cid']]:
        ok = any(t['address_agrees'] for t in tax[x['property_cid']])
        TX[(x['segment'], f, 'tax_reid+addr' if ok else 'tax_reid_only')] += 1
json.dump({'final': {'|'.join(k): v for k, v in sorted(F.items())}, 'tax_overlay': {'|'.join(k): v for k, v in sorted(TX.items())}}, open(WK + 'work/final-table.json', 'w'), indent=1)
for k, v in sorted(F.items()): print(k, v)
print('--- tax report overlay (Wake Tax REID -> target PIN)')
for k, v in sorted(TX.items()): print(k, v)
