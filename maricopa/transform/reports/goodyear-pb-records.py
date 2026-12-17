# Join records from Goodyear Basemaps/Parcels_and_Addressing/MapServer/11 "Permitted Buildings" (one row per permitted building: APN, address, permit number, completion date).
import json,gzip,collections,datetime,os
R=os.environ['COUNTY_REPAIR_JOB_DIR']+'/repair/maricopa-az-permits-v5/'
def dt(d): return datetime.datetime(1970,1,1,tzinfo=datetime.UTC)+datetime.timedelta(milliseconds=d)
out=gzip.open(R+'join/goodyear-permitted-buildings.records.ndjson.gz','wt'); n=0; st=collections.Counter(); yr=collections.Counter(); ut=collections.Counter(); noperm=0
for l in gzip.open(R+'source/goodyear-permitted-buildings/rows.ndjson.gz','rt'):
    r=json.loads(l); a=r['attributes']; g=r.get('geometry') or {}
    st[a.get('PermitStatus')]+=1; ut[a.get('UnitType')]+=1
    d=a.get('CompletionDate'); yr[(dt(d).year//5*5) if d is not None else None]+=1
    if not (a.get('Permit') or '').strip(): noperm+=1; continue
    lat=lon=None
    if g.get('rings'):
        pts=g['rings'][0]; lon=sum(p[0] for p in pts)/len(pts); lat=sum(p[1] for p in pts)/len(pts)
    elif 'x' in g: lon,lat=g['x'],g['y']
    out.write(json.dumps({'id':f"{a.get('Permit')}|{a.get('OBJECTID')}",'apn':a.get('APN'),'line':a.get('Address'),'zip':a.get('Zip'),'cities':['GOODYEAR','LITCHFIELD PARK','AVONDALE','BUCKEYE'],'lat':lat,'lon':lon,'date':dt(d).date().isoformat() if d is not None else None})+'\n'); n+=1
out.close(); print('records with a permit number',n,'rows without permit number (left out)',noperm); print(st.most_common(10)); print(ut.most_common(8)); print('completion 5-year bins',sorted(yr.items(),key=lambda x:(x[0] is None,x[0] or 0)))
