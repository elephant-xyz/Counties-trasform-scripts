# Minimal anonymous client for Mecklenburg County's legacy permit portal (WebPermit / POSSE, "View Permits").
# It only does what the public pages do: open a search page, post the typed value through the page's change form,
# and GET address / project / permit pages by object id. One connection, caller controls the pace.
import re, html, time, urllib.request, urllib.parse, http.cookiejar
BASE = "https://webpermit.mecklenburgcountync.gov/"
UA = "Mozilla/5.0 (compatible; public-data-research)"
class Stop(Exception): pass
class Client:
    def __init__(self):
        self.cj = http.cookiejar.CookieJar(); self.op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.cj)); self.op.addheaders = [("User-Agent", UA)]
        self.requests = 0; self.seconds = 0.0; self.forms = {}
    def _open(self, req, timeout=90):
        t = time.time()
        try: r = self.op.open(req, timeout=timeout); body = r.read().decode("utf-8", "ignore"); status = r.status
        except urllib.error.HTTPError as e: body = e.read().decode("utf-8", "ignore"); status = e.code
        self.requests += 1; self.seconds += time.time() - t
        if status in (403, 429) or status >= 500 or re.search(r"captcha|Attention Required|cf-challenge|Access denied", body[:4000], re.I): raise Stop(f"HTTP {status}: refused, throttled or challenged")
        return status, body
    def get(self, path): return self._open(urllib.request.Request(BASE + path))
    def form(self, presentation):
        if presentation not in self.forms:
            _, page = self.get("Default.aspx?PossePresentation=" + presentation)
            i = page.index("<form id=possedocumentchangeform"); j = page.index("</form>", i); f = page[i:j]
            hid = {m.group(1): html.unescape(m.group(2)) for m in re.finditer(r'<input\s+type=hidden\s+id=\w+\s+name=(\w+)\s+value="([^"]*)"', f)}
            cols = {m.group(1): (m.group(2), m.group(3)) for m in re.finditer(r'name="(\w+?)_\d+_S0"[^>]*?PosseDataChanged\(\'(S0)\',(\d+),', page)}
            m = re.search(r"PosseSubmitLink\('(Default\.aspx\?PossePresentation=" + presentation + r")', (\d+), (\d+)\)", page)
            self.forms[presentation] = (hid, cols, m.group(2), m.group(3))
        return self.forms[presentation]
    def search(self, presentation, **values):
        hid, cols, fdef, pane = self.form(presentation); d = dict(hid)
        ch = ",".join("('C','%s',%s,'%s')" % (cols[k][0], cols[k][1], str(v).replace("'", "\\'")) for k, v in values.items())
        d["datachanges"] = (d.get("datachanges", "") + "," if d.get("datachanges") else "") + ch + ",('F','',0,0)"; d["functiondef"] = fdef; d["paneid"] = pane
        req = urllib.request.Request(BASE + "Default.aspx?PossePresentation=" + presentation, data=urllib.parse.urlencode(d).encode(), headers={"Content-Type": "application/x-www-form-urlencoded", "Referer": BASE + "Default.aspx?PossePresentation=" + presentation})
        return self._open(req)
def text(page): return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", re.sub(r"<script.*?</script>|<style.*?</style>", "", page, flags=re.S))))
def links(page): return sorted(set((m.group(1), m.group(2)) for m in re.finditer(r"PossePresentation=(\w+)&(?:amp;)?PosseObjectId=(\d+)", page)))
