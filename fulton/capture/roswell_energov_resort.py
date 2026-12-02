import json,os,time,urllib.request,sys
U='https://cityofroswellga-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search'
H={'content-type':'application/json','tenantId':'1','tenantName':'roswellgaprod','Tyler-TenantUrl':'Home','Tyler-Tenant-Culture':'en-US'}
KEEP=['CaseId','CaseNumber','CaseType','CaseTypeId','CaseWorkclass','CaseWorkclassId','CaseStatus','CaseStatusId','ApplyDate','IssueDate','ExpireDate','FinalDate','CompleteDate','MainParcel','AddressDisplay','ModuleName']
def post(t):
    with urllib.request.urlopen(urllib.request.Request(U,data=json.dumps(t).encode(),headers=H,method='POST'),timeout=90) as r: return json.load(r)
have={json.loads(l)['CaseId'] for l in open('roswell.jsonl')}
out=open('roswell.jsonl','a'); n=0
for sb,asc,pages in [('ApplyDate',False,15),('ApplyDate',True,100),('FinalDate',False,15)]:
    for page in range(1,pages+1):
        t=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'roswell_energov_request.json'))); t['SortBy']=sb; t['SortAscending']=asc; t['PageNumber']=page
        d=post(t); time.sleep(1.0)
        if not d.get('Result'): print('ERR',sb,asc,page); break
        for e in d['Result']['EntityResults']:
            if e['CaseId'] in have: continue
            have.add(e['CaseId']); o={k:e.get(k) for k in KEEP}; o['_page']=page; o['_sort']=[sb,asc]; out.write(json.dumps(o)+'\n'); n+=1
        if len(have)>=d['Result']['PermitsFound']: break
    print(sb,asc,'total',len(have),flush=True)
    if len(have)>=11350: break
print('added',n,'total',len(have))
