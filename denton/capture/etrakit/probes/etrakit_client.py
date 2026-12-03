"""Minimal, polite anonymous client for CentralSquare eTRAKiT public permit search.

ASP.NET WebForms + Telerik RadGrid. Full (non-async) postbacks are used:
  GET  Search/permit.aspx                -> hidden state (__VIEWSTATE ...)
  POST btnSearch with ddSearchBy/ddSearchOper/txtSearchString -> result grid page 1
  POST __EVENTTARGET=<pager button name>  -> next grid page
  POST __EVENTTARGET=ctl00$cplMain$rgSearchRslts, __EVENTARGUMENT=RowClick;<i> -> detail tabs
Politeness: one request at a time per client, >= MIN_DELAY seconds between requests.
"""
import html as htmllib
import re
import time

import requests

MIN_DELAY = 1.2
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36")

PORTALS = {
    "flower_mound": "https://flmd.csqrcloud.com/community-etrakit/Search/permit.aspx",
    "frisco": "https://etrakit.friscotexas.gov/etrakit/Search/permit.aspx",
    "the_colony": "https://tcol-trk.aspgov.com/eTRAKiT/Search/permit.aspx",
    # City of Denton eTRAKiT (dntn-trk.aspgov.com) no longer resolves (dangling CNAME).
    "denton_city": "https://dntn-trk.aspgov.com/eTRAKiT/Search/permit.aspx",
}


def clean(s):
    s = re.sub(r"<br\s*/?>", " ", s or "", flags=re.I)
    s = re.sub(r"<[^>]+>", " ", s)
    return " ".join(htmllib.unescape(s).replace("\xa0", " ").split())


def hidden_fields(h):
    out = {}
    for m in re.finditer(r"<input[^>]*type=\"hidden\"[^>]*>", h):
        tag = m.group(0)
        n = re.search(r'name="([^"]+)"', tag)
        v = re.search(r'value="([^"]*)"', tag)
        if n:
            out[n.group(1)] = htmllib.unescape(v.group(1)) if v else ""
    return out


class ETrakit:
    def __init__(self, url, log=None):
        self.url = url
        self.s = requests.Session()
        self.s.headers.update({
            "User-Agent": UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        })
        self.last = 0.0
        self.state = {}
        self.html = ""
        self.form = {}
        self.log = log if log is not None else []

    def _req(self, method, kind, **kw):
        wait = MIN_DELAY - (time.time() - self.last)
        if wait > 0:
            time.sleep(wait)
        t0 = time.time()
        err = None
        try:
            r = self.s.request(method, self.url, timeout=60, **kw)
            status, body = r.status_code, r.text
        except requests.RequestException as e:  # timeout / connection
            status, body, err = None, "", type(e).__name__
        dt = time.time() - t0
        self.last = time.time()
        blocked = bool(re.search(r"The requested URL was rejected|cf-chl|g-recaptcha\"|captcha-container", body))
        self.log.append({"kind": kind, "status": status, "seconds": round(dt, 3),
                         "bytes": len(body), "error": err, "blocked": blocked})
        if body:
            self.html = body
            self.state = hidden_fields(body)
        return status, body

    def open(self):
        return self._req("GET", "bootstrap")

    def _post(self, kind, extra):
        data = dict(self.state)
        data.update(self.form)
        data.update(extra)
        return self._req("POST", kind, data=data)

    def search(self, by, oper, value):
        self.form = {
            "ctl00$cplMain$ddSearchBy": by,
            "ctl00$cplMain$ddSearchOper": oper,
            "ctl00$cplMain$txtSearchString": value,
        }
        return self._post("search", {
            "ctl00$cplMain$btnSearch": "Search",
            "__EVENTTARGET": "", "__EVENTARGUMENT": "",
        })

    def pager_targets(self):
        return re.findall(r"__doPostBack\(&#39;(ctl00\$cplMain\$rgSearchRslts\$ctl00\$ctl03\$ctl01\$ctl\d+)&#39;", self.html) or \
            re.findall(r"name=\"(ctl00\$cplMain\$rgSearchRslts\$ctl00\$ctl03\$ctl01\$ctl\d+)\"[^>]*class=\"rgPageNext\"", self.html)

    def next_page(self):
        m = re.search(r'<input[^>]*name="([^"]+)"[^>]*class="rgPageNext"[^>]*>', self.html) or \
            re.search(r'<input[^>]*class="rgPageNext"[^>]*name="([^"]+)"[^>]*>', self.html)
        if not m:
            return None, None
        tag = m.group(0)
        if "onclick=\"return false" in tag:
            return None, None
        return self._post("list_page", {m.group(1): " ", "__EVENTTARGET": "", "__EVENTARGUMENT": ""})

    def row_click(self, i):
        return self._post("detail", {"__EVENTTARGET": "ctl00$cplMain$rgSearchRslts",
                                     "__EVENTARGUMENT": f"RowClick;{i}"})

    # ---------- parsing ----------
    def grid(self):
        h = self.html
        i = h.find('id="ctl00_cplMain_rgSearchRslts_ctl00"')
        if i < 0:
            return [], []
        j = h.find("</table>", h.find("<tbody", i))
        seg = h[i:j]
        heads = [clean(x) for x in re.findall(r"<th[^>]*>(.*?)</th>", seg, re.S)]
        body = seg[seg.find("<tbody"):]
        rows = []
        for tr in re.findall(r"<tr[^>]*class=\"rg(?:Alt)?Row[^\"]*\"[^>]*>(.*?)</tr>", body, re.S):
            cells = [clean(x) for x in re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S)]
            rows.append(dict(zip(heads, cells)) if heads else cells)
        return heads, rows

    def pager_info(self):
        m = re.search(r"(\d[\d,]*)</strong>\s*items in\s*<strong>(\d[\d,]*)</strong>\s*pages", self.html)
        if m:
            return int(m.group(1).replace(",", "")), int(m.group(2).replace(",", ""))
        m = re.search(r"Page\s*<strong>\d+</strong>\s*of\s*<strong>(\d+)</strong>", self.html)
        return None, (int(m.group(1)) if m else None)

    def messages(self):
        out = []
        for idn in ("cplMain_lblNoSearchRslts", "cplMain_lblMoreResults", "cplMain_lblSearchResults",
                    "cplMain_lblMaxResults"):
            m = re.search(r'id="%s"[^>]*>(.*?)</span>' % idn, self.html, re.S)
            if m and clean(m.group(1)):
                out.append(clean(m.group(1)))
        return out

    def detail_text(self):
        h = self.html
        i = h.find('id="cplMain_UpdatePanelDetail"')
        if i < 0:
            i = h.find("RadMultiPageSearch")
        seg = h[i:i + 400000] if i >= 0 else h
        seg = re.sub(r"<script.*?</script>|<style.*?</style>", " ", seg, flags=re.S)
        return clean(seg)

    def labelled_spans(self):
        """id -> text for every <span id="cplMain_ctl..._lblXxx"> in the detail panel."""
        out = {}
        for m in re.finditer(r'<span[^>]*id="(cplMain_[^"]*lbl[^"]*)"[^>]*>(.*?)</span>', self.html, re.S):
            v = clean(m.group(2))
            if v:
                out[m.group(1)] = v
        return out
