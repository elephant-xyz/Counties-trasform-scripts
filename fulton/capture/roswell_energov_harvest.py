import json,os,time,urllib.request
U='https://cityofroswellga-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search'
H={'content-type':'application/json','tenantId':'1','tenantName':'roswellgaprod','Tyler-TenantUrl':'Home','Tyler-Tenant-Culture':'en-US'}
KEEP=['CaseId','CaseNumber','CaseType','CaseTypeId','CaseWorkclass','CaseWorkclassId','CaseStatus','CaseStatusId','ApplyDate','IssueDate','ExpireDate','FinalDate','CompleteDate','MainParcel','AddressDisplay','ModuleName']
tpl=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'roswell_energov_request.json'))); out=open('roswell.jsonl','w'); page=1; total=None; n=0
while True:
    tpl['PageNumber']=page; body=json.dumps(tpl).encode()
    for a in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(U,data=body,headers=H,method='POST'),timeout=90) as r: d=json.load(r); break
        except Exception as e: err=e; time.sleep(5*(a+1))
    else: raise err
    res=d['Result']; total=res['TotalPages']
    for e in res['EntityResults']:
        o={k:e.get(k) for k in KEEP}; o['_page']=page; out.write(json.dumps(o)+'\n'); n+=1
    if page>=total: break
    page+=1; time.sleep(1.0)
print('pages',total,'rows',n)
