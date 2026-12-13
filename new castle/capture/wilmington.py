"""Wilmington, DE Tyler Munis Citizen Self Service: harvest the public permit search, then parse it.

list:    search the first 8 digits of the parcel IDs (one search returns every application in the block) and
         read every result page. Gives each application's parcel, address, status and reference.
details: for every parcel in the list (its first 10 digits: a search also returns its condominium units), open each
         application and each of its permits (number, type, dates).
parse:   permits.ndjson from the detail pages. Owner and contractor names are in the raw pages only.

One request at a time, 1.5 s apart, with the Oracle runtime's own user agent. A 401, 403, login or challenge page
stops the run. The site puts hidden form state in every page that holds more than the page shows: it is sent back
to the site to turn pages, never read and never saved. Raw pages are under <dir>/raw/, one receipt per request in
receipts.jsonl. Resumable: a finished block or parcel (file "done") is not requested again.

usage: python3 -I wilmington.py list|details <dir> <parcel ids file> [parcel ...]   or   parse <dir>"""
import gzip, hashlib, html, http.client, http.cookiejar, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request
from datetime import datetime, timezone

BASE = "https://cityofwilmingtondecitizens.munisselfservice.com/citizens/PermitsInspections/"
UA = "ElephantOraclePermitHarvester/1.0 (+https://elephant.xyz; public-records-research)"
STOP = re.compile(r"cf-chl|challenge-platform|g-recaptcha|hcaptcha|Attention Required|Just a moment\.\.\.", re.I)
STATE = re.compile(r'(name="__(?:VIEWSTATE|EVENTVALIDATION|PREVIOUSPAGE)"[^>]*value=")[^"]*')
text = lambda s: re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


class Retry(Exception):
    pass


class Session:
    def __init__(self, out):
        self.out, self.open = out, urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())).open

    def get(self, url, rel=None, form=None, what=None):
        """One request. Returns (final url, page); saves the page without its form state when rel is given."""
        time.sleep(1.5)
        ts, data = datetime.now(timezone.utc).isoformat(), urllib.parse.urlencode(form).encode() if form else None
        try:
            try:
                r = self.open(urllib.request.Request(url, data, {"User-Agent": UA}), timeout=180)
            except urllib.error.HTTPError as e:
                r = e
            status, final, wait = r.status, r.geturl(), r.headers.get("Retry-After")
            body = b"" if status in (401, 403) else r.read()  # a refusal stops the run even if its page is cut short
        except (OSError, http.client.HTTPException) as e:
            raise Retry(f"{url}: {e}")
        page = body.decode("utf-8", errors="replace")
        saved = STATE.sub(r"\1", page).encode()
        with open(f"{self.out}/receipts.jsonl", "a") as f:
            f.write(json.dumps({"url": url, "method": "POST" if form else "GET", "request": what, "fetched_at": ts, "status": status,
                                "bytes": len(saved), "sha256": hashlib.sha256(saved).hexdigest(), "file": rel and f"raw/{rel}"}) + "\n")
        if status in (401, 403) or "login" in final.lower() or STOP.search(page[:20000]):
            sys.exit(f"stopped: the source refused the request (HTTP {status}) at {final}")
        if status != 200 or "timeout.aspx" in final.lower():
            time.sleep(int(wait) if (wait or "").isdigit() else 0)
            raise Retry(f"HTTP {status} at {final}")
        if rel:
            os.makedirs(os.path.dirname(f"{self.out}/raw/{rel}"), exist_ok=True)
            with gzip.open(f"{self.out}/raw/{rel}", "wb") as f:
                f.write(saved)
        return final, page

    def post(self, at, target, arg, rel):
        url, page = at
        return self.get(url, rel, fields(page) | {"__EVENTTARGET": target, "__EVENTARGUMENT": arg}, f"{target.split('$')[-1]} {arg}".strip())

    def search(self, parcel, folder):
        """Every result page of one parcel search."""
        url, page = self.get(BASE + "Default.aspx")
        name = lambda end: re.search(rf'name="([^"]*SearchControl[^"]*{end})"', page)[1]
        form = fields(page) | {name("ParcelIdTextBox"): parcel, name("FormLayoutItem7[^\"]*Button1"): "Search"}
        at = self.get(url, f"{folder}/page-0001.html.gz", form, f"parcel {parcel}")
        if "No records were found" in at[1]:
            return
        yield from self.pages(at, "Applications", "ApplicationsGridView", folder, "page")

    def pages(self, at, label, grid, folder, prefix):
        total, n = int(re.search(rf"{label} \((\d+) found\)", text(at[1]))[1]), 1
        yield at
        while n * 10 < total:
            n += 1
            target = next((t for t, a in links(at[1]) if t.endswith(grid)), None)
            if not target:  # the site sent its search page back instead of the results
                raise Retry(f"{folder}: page {n - 1} has no {label} pager")
            at = self.post(at, target, f"Page${n}", f"{folder}/{prefix}-{n:04d}.html.gz")
            yield at


def fields(page):
    """What a browser sends back with the page's form: every input except buttons and empty checkboxes."""
    out = {}
    for tag in re.findall(r"<input\b[^>]*>", page):
        a = dict(re.findall(r'(\w+)="([^"]*)"', tag))
        if a.get("name") and a.get("type") not in ("submit", "button", "image") and (a.get("type") != "checkbox" or "checked" in tag):
            out[a["name"]] = html.unescape(a.get("value", ""))
    return out


links = lambda page: re.findall(r"__doPostBack\('([^']*)','([^']*)'\)", html.unescape(page))


def applications(page):
    """Rows of a result page: (link target, {reference, parcel, address, status})."""
    for row in re.findall(r"<tr[^>]*>((?:(?!<tr).)*?ApplicationLink.*?)</tr>", page, re.S):
        c = [text(x) for x in re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)]
        yield links(row)[0][0], {"reference": c[4], "parcel": c[2], "address": c[0], "status": c[3]}


def permits(page):
    """Links of an application's permits; fee lines have no permit number and are skipped."""
    for row in re.findall(r"<tr[^>]*>((?:(?!<tr).)*?Select\$\d+.*?)</tr>", page, re.S):
        if text(re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)[2]):
            yield next(x for x in links(row) if x[1].startswith("Select$"))


def units(out, kind, todo, work):
    """Run work(session, unit) for every unit not done yet; a failed unit starts again in a new session."""
    todo = [u for u in todo if not os.path.exists(f"{out}/raw/{kind}/{u}/done")]
    print(kind, "to do", len(todo), flush=True)
    for i, u in enumerate(todo, 1):
        for attempt in range(1, 9):  # waits 1 min doubling to 1 h, about 3 h in all
            try:
                n = work(Session(out), u)
                break
            except Retry as e:
                print("retry", u, e, flush=True)
                time.sleep(min(3600, 30 * 2 ** attempt))
        else:
            sys.exit(f"gave up: {u}")
        os.makedirs(f"{out}/raw/{kind}/{u}", exist_ok=True)
        open(f"{out}/raw/{kind}/{u}/done", "w").write(f"{n}\n")
        print(datetime.now().strftime("%m-%d %H:%M:%S"), f"{i}/{len(todo)}", u, n, flush=True)
    print("DONE", kind, flush=True)


def block(s, prefix):
    pages = [page for _, page in s.search(prefix, f"list/{prefix}")]
    rows = [a for page in pages for _, a in applications(page)]
    if pages and len(rows) != int(re.search(r"Applications \((\d+) found\)", text(pages[0]))[1]):
        raise Retry(f"block {prefix}: {len(rows)} rows, the site reports another total")
    return len(rows)


def parcel(s, pid):
    n = 0
    for at in s.search(pid, f"details/{pid}"):
        for target, a in applications(at[1]):
            if not a["parcel"].startswith(pid):
                sys.exit(f"stopped: parcel {pid} returned an application of {a['parcel']}")
            app = s.post(at, target, "", f"details/{pid}/app-{a['reference']}.html.gz")
            if f"Application reference {a['reference']} " not in text(app[1]):
                raise Retry(f"application {a['reference']} opened another page")
            for p, page in enumerate(s.pages(app, "Permits", "PermitsGrid", f"details/{pid}", f"app-{a['reference']}-permits")):
                for t, arg in permits(page[1]):
                    s.post(page, t, arg, f"details/{pid}/permit-{a['reference']}-{p * 10 + int(arg[7:]):03d}.html.gz")
                    n += 1
    return n


def listed(out):
    """Parcels that have an application in the list, without the unit suffix."""
    return {a["parcel"][:10] for d, _, names in os.walk(f"{out}/raw/list") for n in names if n.startswith("page-")
            for _, a in applications(gzip.open(f"{d}/{n}", "rt", encoding="utf-8", errors="replace").read())}


def parse(out):
    cell = lambda page, name: text((re.search(rf'id="[^"]*_{name}"[^>]*>(.*?)</span>', page, re.S) or ["", ""])[1]) or None
    read = lambda f: gzip.open(f, "rt", encoding="utf-8", errors="replace").read()
    with open(f"{out}/permits.ndjson", "w") as f:
        for pid in sorted(os.listdir(f"{out}/raw/details")):
            d = f"{out}/raw/details/{pid}"
            for fn in sorted(x for x in os.listdir(d) if x.startswith("permit-")):
                page, ref = read(f"{d}/{fn}"), fn.split("-")[1]
                number = re.search(r"Permit #(\S+)", text(page))
                if not number:  # a fee line
                    continue
                app = text(read(f"{d}/app-{ref}.html.gz"))
                f.write(json.dumps({
                    "parcel": re.search(r"Parcel ID (\S+)", app)[1], "reference": ref, "number": number[1],
                    "type": cell(page, "PermitTypeLabel"), "status": cell(page, "StatusLabel"), "issued": cell(page, "IssuedLabel"),
                    "expires": cell(page, "ExpiresLabel"), "activity": (re.search(r"Project/Activity (.*?) Location ", app) or ["", None])[1],
                    "address": (re.search(r" Location (.*?) Owner Name ", app) or ["", None])[1], "source_url": BASE + "Default.aspx"}) + "\n")


if __name__ == "__main__":
    if len(sys.argv) < (3 if sys.argv[1:2] == ["parse"] else 4) or sys.argv[1] not in ("list", "details", "parse"):
        sys.exit(__doc__)
    cmd, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    if cmd == "parse":
        parse(out)
    else:
        ids = sys.argv[4:] or sorted(set(open(sys.argv[3]).read().split()))
        if cmd == "list":
            units(out, "list", sorted({i[:8] for i in ids}), block)
        else:
            units(out, "details", sys.argv[4:] or sorted(listed(out)), parcel)
