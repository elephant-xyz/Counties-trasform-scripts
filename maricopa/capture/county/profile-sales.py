import sys, zipfile, io, collections, json
z=zipfile.ZipFile(sys.argv[1]); C=collections.Counter
n=0; bad=C(); ids=C(); yr=C(); dt=C(); key=C(); price0=0; ds=C()
head=None
for line in io.TextIOWrapper(z.open('Data/Sales_Affidavits.txt'),encoding='latin1'):
    v=line.rstrip('\r\n').split('|')
    if head is None: head=v; continue
    n+=1
    if len(v)!=len(head): bad[len(v)]+=1; continue
    r=dict(zip(head,v)); ids[r['PARCELNUMBER']]+=1
    yr[r['SALEDATE_MMYYYY'][2:]]+=1; dt[r['DEEDTYPE']]+=1; ds[r['DEEDSTATUS']]+=1
    key[(r['PARCELNUMBER'],r['DEEDNUMBER'])]+=1
    if not r['SALEPRICE'] or float(r['SALEPRICE'] or 0)<=0: price0+=1
print(json.dumps({'rows':n,'bad':bad,'parcels':len(ids),'max_per_parcel':max(ids.values()),'parcels_multi':sum(1 for v in ids.values() if v>1),'dup_parcel_deed':sum(1 for v in key.values() if v>1),'price_le0':price0,'years':sorted(yr.items()),'deedtype':dt.most_common(),'deedstatus':ds.most_common()}))
