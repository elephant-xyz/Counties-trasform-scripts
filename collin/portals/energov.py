"""Tyler EnerGov anonymous permit-list client (Collin city portals)."""
import json, urllib.request, copy, time

TENANTS = {
    "allen": ("cityofallentx-energovweb.tylerhost.net", "AllenTXProd"),
    "prosper": ("prospertx-energovweb.tylerhost.net", "ProsperTXProd"),
    "princeton": ("princetontx-energovweb.tylerhost.net", "Princeton Tx"),
    # host/path form: portal lives at that path instead of /apps/selfservice
    "mckinney": ("egov.mckinneytexas.org/EnerGov_Prod/SelfService", "EnerGovProd"),
    "collin-county": ("erpmunispub.collincountytx.gov/energovprod/selfservice", "EnerGovProd"),
}
CAP = 10000

class Client:
    def __init__(self, city, delay=0.5):
        host, tenant = TENANTS[city]
        self.portal = f"https://{host}" if "/" in host else f"https://{host}/apps/selfservice"
        self.city, self.base, self.delay = city, self.portal + "/api", delay
        self.h = {"Content-Type": "application/json;charset=utf-8", "Accept": "application/json", "tenantId": "1",
                  "tenantName": tenant, "Tyler-TenantUrl": tenant, "Tyler-Tenant-Culture": "en-US", "User-Agent": "Mozilla/5.0"}
        self.crit = self.call("/energov/search/criteria")["Result"]

    def call(self, path, body=None):
        for a in range(5):
            try:
                req = urllib.request.Request(self.base + path, data=json.dumps(body).encode() if body is not None else None,
                                             headers=self.h, method="POST" if body is not None else "GET")
                r = json.load(urllib.request.urlopen(req, timeout=120))
                time.sleep(self.delay)
                return r
            except Exception as e:
                if a == 4: raise
                time.sleep(15 * (a + 1))

    def search(self, keyword, page=1, size=500, asc=False):
        q = copy.deepcopy(self.crit)
        q.update(Keyword=keyword, ExactMatch=True, SearchModule=1, FilterModule=2, PageNumber=page, PageSize=size,
                 SortBy="PermitNumber.keyword", SortAscending=asc)
        q["PermitCriteria"].update(PermitTypeId="none", PermitStatusId="none", SortBy="PermitNumber.keyword", SortAscending=asc)
        r = self.call("/energov/search/search", q)["Result"]
        return r["PermitsFound"], [e for e in (r["EntityResults"] or []) if e.get("ModuleName") == 2 or e.get("CaseNumber")]
