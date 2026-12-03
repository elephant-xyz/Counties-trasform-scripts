import csv,collections,json,re,sys
props=json.load(open('work/dcad-props-c36-c20.json'))['C36']
def norm(s): return re.sub(r'\s+',' ',(s or '').upper().strip())
idx=collections.defaultdict(set)
for p in props:
  if p['situsStreetNumb'] and p['situsStreetName']:
    idx[(norm(p['situsStreetNumb']),norm(p['situsStreetPrefix']),norm(p['situsStreetName']),norm(p['situsStreetSuff']))].add(p['pid'])
dcad=[json.loads(l) for l in open('work/dcad-c36-c20.jsonl')]
dcad_by_pn=collections.defaultdict(set)
for x in dcad:
  if x['issuer']=='C36' and x['permitNumber']: dcad_by_pn[x['permitNumber'].strip().upper()].add(x['pID'])
zips={'76177','76262','76226','76247','76052','76078','76259','76092','76244','76131','76179','76248','76137',''}
f=open('raw/fortworth-development-permits.csv',encoding='utf-8-sig',newline='')
stats=collections.Counter(); yrs=collections.Counter(); types=collections.Counter()
out=open('work/fw-denton-linked-candidates.jsonl','w')
for r in csv.DictReader(f):
  pn=r['Permit_No'].strip().upper()
  key=(norm(r['Addr_No']),norm(r['Direction']),norm(r['Street_Name']),norm(r['Street_Suffix']))
  pids=idx.get(key,set())
  via=None
  if pn in dcad_by_pn and len(dcad_by_pn[pn])==1: via='dcad_permit_number_exact'; pid=next(iter(dcad_by_pn[pn]))
  elif pn in dcad_by_pn: via='dcad_permit_number_multi'; pid=sorted(dcad_by_pn[pn])
  elif len(pids)==1: via='situs_address_unique'; pid=next(iter(pids))
  elif len(pids)>1: via='situs_address_ambiguous'; pid=None
  else: continue
  stats[via]+=1
  m=re.match(r'(\d+)/(\d+)/(\d{4})',r['File_Date'] or ''); y=m.group(3) if m else ''
  if via in('dcad_permit_number_exact','situs_address_unique'): yrs[y]+=1; types[r['Permit_Type']]+=1
  out.write(json.dumps({'permit_no':r['Permit_No'],'via':via,'dcad_pid':pid,'zip':r['Zip_Code'],'file_date':r['File_Date'],'type':r['Permit_Type']})+'\n')
print(dict(stats)); print(sorted(yrs.items())); print(types.most_common())
