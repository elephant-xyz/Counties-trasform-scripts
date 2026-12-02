# Missing accounts by city jurisdiction code / class, and HCAD permits.txt rows on missing accounts by drop reason.
import sys, os, csv, collections, json
R=os.environ['HARRIS_REPAIR_DIR']
have=set(open(f'{R}/repair/harris-tx-permits-v5/work/have-v4.txt').read().split())
jn={}
for l in open(f'{R}/repair/harris-tx/source/full/Code_description_real/desc_r_12_real_jurisdictions.txt',encoding='latin1').read().split('\n')[1:]:
    c=l.split('\t')
    if len(c)>=2 and c[0].strip(): jn[c[0].strip()]=c[1].strip()
CITY=set(k for k,v in jn.items() if v.upper().startswith('CITY OF') or 'VILLAGE' in v.upper() or v.upper().startswith('TOWN'))
tot=collections.Counter(); miss=collections.Counter(); cls=collections.Counter(); roll={}
for i,l in enumerate(open(f'{R}/repair/harris-tx-permits-v4/work-houston/roll.tsv',encoding='utf8')):
    if i==0: continue
    f=l.rstrip('\n').split('\t'); a=f[0]; js=[j for j in f[12].split() if j in CITY]; key=js[0] if js else 'UNINC'
    roll[a]=(key,f[11],f[2])
    tot[key]+=1
    if a not in have: miss[key]+=1; cls[(key if key in('061','UNINC') else 'othercity', f[11][:1])]+=1
print('roll',len(roll),'have',len(have),'missing',sum(miss.values()))
for k,n in miss.most_common(45): print(k, jn.get(k,''), tot[k], n, f'{100*(tot[k]-n)/tot[k]:.1f}%')
print(sorted(cls.items(), key=lambda x:-x[1])[:30])
# HCAD permits rows on missing accounts
r=csv.reader(open(f'{R}/repair/harris-tx/source/full/Real_acct_owner/permits.txt',encoding='latin1'),delimiter='\t',quoting=csv.QUOTE_NONE)
H=next(r); ix={h:i for i,h in enumerate(H)}
c=collections.Counter(); accts=collections.defaultdict(set); ex=collections.defaultdict(list)
for row in r:
    if len(row)<len(H): continue
    a=row[0].strip()
    if a in have or a not in roll: continue
    k=(row[ix['agency_id']].strip() or '-', row[ix['permit_type']].strip(), row[ix['permit_tp_descr']].strip())
    c[k]+=1; accts[k].add(a)
    if len(ex[k])<3: ex[k].append(row[ix['dscr']].strip()[:60]+' | '+row[ix['issue_date']])
allm=set().union(*accts.values()) if accts else set()
print('missing accounts with any HCAD permits.txt row:',len(allm))
for k,n in c.most_common(40): print(k,n,len(accts[k]),ex[k])
json.dump(sorted(allm),open(f'{R}/repair/harris-tx-permits-v5/work/missing-with-hcad-row.json','w'))
