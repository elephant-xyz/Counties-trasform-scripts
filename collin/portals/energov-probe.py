import json,sys,urllib.request,copy,time
S,tenant,host=sys.argv[1],sys.argv[2],sys.argv[3]
B=f"https://{host}/apps/selfservice/api"
H={"Content-Type":"application/json;charset=utf-8","Accept":"application/json","tenantId":"1","tenantName":tenant,"Tyler-TenantUrl":tenant,"Tyler-Tenant-Culture":"en-US","User-Agent":"Mozilla/5.0"}
def call(path,body=None):
    req=urllib.request.Request(B+path,data=json.dumps(body).encode() if body is not None else None,headers=H,method="POST" if body is not None else "GET")
    return json.load(urllib.request.urlopen(req,timeout=90))
base=call("/energov/search/criteria")["Result"]
base.update(ExactMatch=True,SearchModule=1,FilterModule=2,PageNumber=1,SortBy='IssueDate',SortAscending=False)
base['PermitCriteria'].update(PermitTypeId='none',PermitStatusId='none',SortBy='PermitNumber.keyword')
def s(kw,size=1,page=1):
    q=copy.deepcopy(base); q.update(Keyword=kw,PageSize=size,PageNumber=page); return call("/energov/search/search",q)["Result"]
t=s("",1)['PermitsFound']; print(tenant,"all",t)
r=s("2024",500); print("pagesize500 ->",len(r['EntityResults']))
tot=0
for y in range(2000,2028):
    n=s(str(y))['PermitsFound']; 
    if n: print(y,n); tot+=n
print("sum years",tot,"vs all",t)
