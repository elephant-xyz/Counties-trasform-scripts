# Held = same permit number AND same issue date (numbers were reused: the pre-1998 series restarts in 1998).
# Builds join records from the Scottsdale My_Neighborhood/MapServer/1 download: permits whose number is not in the held OpenData_Tabular/12 table.
import json,gzip,collections,datetime,os
R=os.environ['COUNTY_REPAIR_JOB_DIR']+'/repair/'
def dt(d): return datetime.datetime(1970,1,1,tzinfo=datetime.UTC)+datetime.timedelta(milliseconds=d)
have=set()
for l in gzip.open(R+'maricopa-az-permits/source/scottsdale/rows.ndjson.gz','rt'):
    a=json.loads(l)['attributes']; d=a.get('IssueDate'); have.add((str(a.get('PermitNumber')), dt(d).date().isoformat() if d is not None else None))
yr=collections.Counter(); yrn=collections.Counter(); n=0; nn=0; types=collections.Counter(); seen=set()
out=gzip.open(R+'maricopa-az-permits-v5/join/scottsdale-myn.records.ndjson.gz','wt')
for l in gzip.open(R+'maricopa-az-permits-v5/source/scottsdale-my-neighborhood-permits/rows.ndjson.gz','rt'):
    r=json.loads(l); a=r['attributes']; g=r.get('geometry') or {}
    n+=1; d=a.get('issuance_date'); y=dt(d).year if d is not None else None
    yr[y]+=1; pn=str(a.get('permit_number'))
    if (pn, dt(d).date().isoformat() if d is not None else None) in have: continue
    k=(pn,a.get('address'))
    if k in seen: continue
    seen.add(k); nn+=1; yrn[y]+=1; types[(a.get('permit_type_desc') or '').strip()]+=1
    out.write(json.dumps({'id':pn+'|'+str(a.get('OBJECTID')),'line':' '.join((a.get('address') or '').split()),'cities':['SCOTTSDALE'],'lat':g.get('y'),'lon':g.get('x'),'date':dt(d).date().isoformat() if d is not None else None})+'\n')
out.close()
print('rows',n,'not in open-data table',nn)
print('all by year',sorted((k,v) for k,v in yr.items() if k))
print('new by year',sorted((k,v) for k,v in yrn.items() if k))
print(types.most_common(30))
