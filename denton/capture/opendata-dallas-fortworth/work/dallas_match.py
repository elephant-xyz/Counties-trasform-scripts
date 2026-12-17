import csv,collections,json,re,sys
files=sys.argv[1:]
dcad=[json.loads(l) for l in open('work/dcad-c36-c20.jsonl') if '"C20"' in l]
props=json.load(open('work/dcad-props-c36-c20.json'))['C20']
def norm(s): return re.sub(r'\s+',' ',(s or '').upper().strip())
addr=collections.defaultdict(set)
for p in props:
  if p['situsStreetNumb'] and p['situsStreetName']:
    a=' '.join(x for x in [norm(p['situsStreetNumb']),norm(p['situsStreetPrefix']),norm(p['situsStreetName']),norm(p['situsStreetSuff'])] if x)
    addr[a].add(p['pid'])
dal={}; n=0; yrs=collections.Counter(); zips=collections.Counter(); amatch=collections.Counter(); ayrs=collections.Counter()
for fn in files:
  for r in csv.DictReader(open(fn,newline='',encoding='utf-8-sig')):
    n+=1; pn=r['Permit Number'].strip().upper(); dal.setdefault(pn,r); dal.setdefault(pn.split('_')[0],r)
    d=r['Issued Date']; m=re.search(r'(\d{2,4})$',d.split(' ')[0]) ; y=m.group(1) if m else ''
    y=('20'+y) if len(y)==2 else y; yrs[y]+=1
    z=(r['Zip Code'] or '')[:5]; zips[z]+=1
    a=re.sub(r',.*$','',norm(r['Street Address'])); pids=addr.get(a,set())
    if len(pids)==1: amatch['unique']+=1; ayrs[y]+=1
    elif len(pids)>1: amatch['ambiguous']+=1
print('rows',n,'uniq',len(dal)); print(sorted(yrs.items()))
print('75287',zips['75287'],'75248',zips['75248'],'75252',zips['75252'])
print('addr match',dict(amatch), sorted(ayrs.items()))
by=collections.defaultdict(lambda:[0,0]); miss=[]
for x in dcad:
  p=(x['permitNumber'] or '').strip().upper(); y=(x['issueDate'] or 'None')[:4]
  by[y][0]+=1
  if p and p in dal: by[y][1]+=1
  else: miss.append(p)
t=sum(v[0] for v in by.values()); h=sum(v[1] for v in by.values()); print('DCAD C20',t,'hit',h,round(h/t,4))
for y in sorted(by): print(y,by[y],round(by[y][1]/by[y][0],3))
print('miss sample',[m for m in miss if m][:25])
