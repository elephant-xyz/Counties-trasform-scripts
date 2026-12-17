import sys, zipfile, io, collections, json
z = zipfile.ZipFile(sys.argv[1])
c = collections.Counter; pt=c(); dt=c(); puc=c(); n=0; keys=c(); ids=set(); dup=0; tac=c(); noaddr=0; lc=c(); cy=c(); sd=c(); fmt=c()
import re
for name in sorted(z.namelist()):
    if not name.startswith('Data/'): continue
    with z.open(name) as f:
        head=None
        for line in io.TextIOWrapper(f, encoding='latin1'):
            v=line.rstrip('\r\n').split('|')
            if head is None: head=v; continue
            n+=1
            if len(v)!=len(head): keys['badwidth']+=1; continue
            r=dict(zip(head,v))
            k=r['FolioKey']
            if k in ids: dup+=1
            ids.add(k)
            fmt[re.sub(r'\d','9',re.sub(r'[A-Z]','A',k))]+=1
            pt[r['PropertyType']]+=1; dt[r['DeedType']]+=1; puc[r['PUC'][:2]]+=1
            if not r['SitusAddress'].strip(): noaddr+=1
            lc[r['LandClass'].split(' ')[-1] if r['LandClass'] else '']+=1
            sd['sale' if r['SaleDate'] else 'nosale']+=1
            cy['cy' if r['ConstrYear'] else 'nocy']+=1
print(json.dumps(dict(rows=n,distinct=len(ids),dup=dup,badwidth=keys['badwidth'],noaddr=noaddr,fmt=fmt.most_common(10),ptype=pt.most_common(),deedtype=dt.most_common(),puc2=puc.most_common(40),landclass=lc.most_common(20),sale=sd,constr=cy),indent=0))
