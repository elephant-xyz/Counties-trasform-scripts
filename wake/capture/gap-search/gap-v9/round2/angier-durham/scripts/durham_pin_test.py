import os
"""Rule (a) test: Durham PIN (sheet form MMMM-SS-BB-LLLL -> MMMMBBLLLL, or plain 10 digits) equals a current Wake PIN.
Offline: reads round-1 raw records + Wake hub parcels. Validates against round-1 strong links."""
import json, csv, re, collections, sys
R1=os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/angier-durham'
wake={}
for r in csv.DictReader(open(os.environ['WAKE_WORK_DIR'] + '/track-b/src/hub-parcels/parcels.csv',encoding='utf-8-sig')):
    wake[r['PIN_NUM']]=(r['SITE_ADDRESS'].strip().upper(), r['CITY_DECODE'])
def norm(p):
    if not p: return None
    s=p.strip()
    m=re.fullmatch(r'(\d{4})-(\d{2})-(\d{2})-(\d{4})',s)
    if m: return m.group(1)+m.group(3)+m.group(4)
    if re.fullmatch(r'\d{10}',s): return s
    return None
strong={'strict_point_and_address','same_number_as_strict_co_and_address','subdivision_lot_number','subdivision_lot_number_and_address'}
link={}
for l in open(R1+'/permits.ndjson'):
    r=json.loads(l)
    if r['match_basis'] in strong and r['source']=='durham_building_permit': link[r['number']]=r['matched_wake_pin']
tg={r['pin']:r for r in csv.DictReader(open(os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/angier-durham-no-permit.csv'))}
agree=dis=0; hits=collections.Counter(); tgt_hits=collections.defaultdict(list); fmt=collections.Counter()
for l in open(R1+'/raw/durham-countywide-12/records.ndjson'):
    a=json.loads(l)['attributes']; p=a.get('PIN15') or a.get('PIN')
    n=norm(p); fmt['sheet' if p and '-' in p else ('10d' if n else 'other')]+=1
    if not n or n not in wake: continue
    hits[wake[n][1]]+=1
    if a['PermitNum'] in link:
        if link[a['PermitNum']]==n: agree+=1
        else: dis+=1
    if n in tg: tgt_hits[n].append((a['PermitNum'],a['ISSUE_DATE'],(a.get('DESCRIPTION') or '')[:60]))
print('pin formats',dict(fmt)); print('BP rows whose PIN equals a Wake PIN, by Wake city',dict(hits))
print('vs round-1 strong links: agree',agree,'disagree',dis)
print('targets hit by PIN equality:',len(tgt_hits))
for k,v in tgt_hits.items(): print(k,tg[k]['address'],v[:3])
