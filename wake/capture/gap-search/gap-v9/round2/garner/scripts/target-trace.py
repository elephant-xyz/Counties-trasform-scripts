# Report-only: for each target, which held Garner cases print its (normalised) loose key, and why none reached it.
import os
import json,csv,collections as C
exec(open(os.environ['WAKE_WORK_DIR'] + '/track-e/gap-v9/round2/garner/scripts/link-normalized.py').read().split("\ndef main")[0])
full,loose,names,prop=load_index()
T={r['property_cid']:r for r in csv.DictReader(open(W/'track-e/gap-v9/garner-no-permit.csv'))}
rows=[json.loads(l) for l in open(W/'track-b/garner/rows.ndjson')]
sk={(x['number'],x['file'],x['page']):x for x in map(json.loads,open(W/'track-b/garner/skipped.ndjson'))}
sk_num={x['number']:x for x in sk.values()}
wr={json.loads(l)['number']:json.loads(l) for l in open(W/'track-b/garner/permits.ndjson')}
cand={json.loads(l)['number']:json.loads(l) for l in open(OUT/'link-candidates.ndjson')}
byk=C.defaultdict(list)
for r in rows:
  a=' '.join((r.get('addr') or [])[:-1]) if r.get('addr') else None
  t,_=normalise(a,names); kf,kl,_u=addr_key(t)
  if kl: byk[kl].append((r,kf))
res=C.Counter(); seg=C.defaultdict(C.Counter)
for pc,t in T.items():
  kf,kl,_u=addr_key(t['address']); hs=byk.get(kl,[])
  if not hs: why='address_never_printed'
  else:
    whys=set()
    for r,ckf in hs:
      n=r['number']
      if n in cand and pc in cand[n]['target_property_cids']: whys.add('0_now_candidate')
      elif n in wr: whys.add('written_to_other_pin(full key differs: '+('dir/suffix' if ckf!=kf else 'same')+')')
      elif n in sk_num:
        x=sk_num[n]
        whys.add('skipped:'+x['reason']+(':'+x.get('cls','') if x['reason']=='no_single_address_match' else ''))
      else: whys.add('other')
    why=sorted(whys)[0]
  res[why]+=1; seg[why][t['segment']]+=1
for k,v in res.most_common(): print(v,k,dict(seg[k]))
print('---')
for pc,t in T.items():
  kf,kl,_u=addr_key(t['address'])
  for r,ckf in byk.get(kl,[]):
    n=r['number']
    if n in sk_num and sk_num[n].get('cls')=='no_match' and not (n in cand): print('NM',t['address'],'|',r['addr'],sk_num[n].get('address'))
    if n in wr and ckf!=kf: print('DS',t['address'],'|',r['addr'],wr[n]['pin'],t['pin'])
from collections import Counter
print(Counter((t['year_built'] or '')[:3] for pc,t in T.items() if t['segment']=='built_2000_plus'))
