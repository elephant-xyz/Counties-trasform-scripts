"""eTRAKiT (ASP.NET WebForms) public permit search client."""
import re, html, time, urllib.request, urllib.parse, http.cookiejar

def fields(page):
    out = {}
    for m in re.finditer(r'<input[^>]*type="hidden"[^>]*>', page):
        n = re.search(r'name="([^"]+)"', m.group(0)); v = re.search(r'value="([^"]*)"', m.group(0))
        if n: out[n.group(1)] = html.unescape(v.group(1)) if v else ""
    return out

class Client:
    def __init__(self, base, delay=1.0):
        self.base, self.delay = base.rstrip("/"), delay
        self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self.op.addheaders = [("User-Agent", "Mozilla/5.0")]
        self.page = self.get("/Search/permit.aspx")

    def get(self, path):
        r = self.op.open(self.base + path, timeout=120).read().decode("utf-8", "replace"); time.sleep(self.delay); return r

    def post(self, data):
        body = urllib.parse.urlencode(data).encode()
        for a in range(5):
            try:
                r = self.op.open(urllib.request.Request(self.base + "/Search/permit.aspx", data=body), timeout=180).read().decode("utf-8", "replace")
                time.sleep(self.delay); return r
            except Exception:
                if a == 4: raise
                time.sleep(20 * (a + 1))

    def search(self, by, oper, value):
        f = fields(self.page)
        f.update({"__EVENTTARGET": "ctl00$cplMain$btnSearch", "ctl00$cplMain$ddSearchBy": by,
                  "ctl00$cplMain$ddSearchOper": oper, "ctl00$cplMain$txtSearchString": value})
        self.page = self.post(f)
        return self.page

    def postback(self, target, arg=""):
        f = fields(self.page); f.update({"__EVENTTARGET": target, "__EVENTARGUMENT": arg})
        self.page = self.post(f); return self.page
