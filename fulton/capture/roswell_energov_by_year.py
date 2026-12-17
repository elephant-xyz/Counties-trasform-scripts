import json,os,time,urllib.request,sys
U='https://cityofroswellga-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search'
H={'content-type':'application/json','tenantId':'1','tenantName':'roswellgaprod','Tyler-TenantUrl':'Home','Tyler-Tenant-Culture':'en-US'}
KEEP=['CaseId','CaseNumber','CaseType','CaseTypeId','CaseWorkclass','CaseWorkclassId','CaseStatus','CaseStatusId','ApplyDate','IssueDate','ExpireDate','FinalDate','CompleteDate','MainParcel','AddressDisplay','ModuleName']
def post(t):
    with urllib.request.urlopen(urllib.request.Request(U,data=json.dumps(t).encode(),headers=H,method='POST'),timeout=90) as r: return json.load(r)
have={json.loads(l)['CaseId'] for l in open('roswell.jsonl')}
out=open('roswell.jsonl','a'); n=0
for y in range(1990,2028):
    t=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'roswell_energov_request.json'))); t['PermitCriteria']['ApplyDateFrom']=f'{y}-01-01T00:00:00'; t['PermitCriteria']['ApplyDateTo']=f'{y}-12-31T23:59:59'
    page=1
    while True:
        t['PageNumber']=page; d=post(t); time.sleep(1.0)
        if not d.get('Result'): print('ERR',y,page,str(d)[:200]); break
        res=d['Result']
        for e in res['EntityResults']:
            if e['CaseId'] in have: continue
            have.add(e['CaseId']); o={k:e.get(k) for k in KEEP}; o['_page']=page; o['_criteria']={'ApplyDateFrom':t['PermitCriteria']['ApplyDateFrom'],'ApplyDateTo':t['PermitCriteria']['ApplyDateTo']}; out.write(json.dumps(o)+'\n'); n+=1
        if page>=res['TotalPages']: break
        page+=1
    print(y, res['PermitsFound'] if d.get('Result') else None, 'new so far', n, flush=True)
print('added',n,'total',len(have))
