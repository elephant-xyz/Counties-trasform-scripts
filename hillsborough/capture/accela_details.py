"""Fetch the Accela record page of every listed permit that is not in the HCPA copy, so each permit is linked to
the parcel the issuer itself recorded (STRAP / folio on the page), plus license, job value and description.

Record pages are reached by number through the portal's global search (one GET, redirected to the record page).
Order: building and trade permits first, other record types after. Resumable; one request at a time with pauses and
regular cool-downs; long back-off on blocks. Saves the record section of each page to raw/<agency>_accela/detail/.
Usage: accela_details.py <H> <AGENCY> <AGENCY_ID in HCPA layer 4>
"""
import csv, datetime, glob, gzip, json, os, re, sys, time
import requests
from bs4 import BeautifulSoup

H = os.path.abspath(sys.argv[1]); AG = sys.argv[2]; HCPA_AG = sys.argv[3]
D = f"{H}/raw/{AG.lower()}_accela"; os.makedirs(f"{D}/detail", exist_ok=True)
LOG = open(f"{D}/detail.log", "a")
PAUSE, COOL_EVERY, COOL = 2.5, 40, 75
SKIP_TYPE = re.compile(r"Add Contractor|Add Contact|Extension|Plan Revision|Revision to|Certificate of", re.I)
SKIP_PREFIX = ("BLDLP-", "BLDEXT-", "BLDCO-", "BLDCC-", "HC-BLDLP-", "HC-BLDEXT-")
LATER = re.compile(r"Tree|Utility Application|Site Plan|Zoning|Right of Way|Sign|Special Event|Sidewalk Cafe", re.I)
n_req = 0


def log(*a):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, file=LOG, flush=True)


def hcpa_numbers():
    nums = set()
    for f in glob.glob(f"{H}/raw/permits/pages/*"):
        for ft in json.loads(gzip.open(f).read())["features"]:
            a = ft["attributes"]
            if a.get("AGENCY_ID") == HCPA_AG and a.get("PERMIT_NUM"):
                nums.add(a["PERMIT_NUM"].strip().upper())
    return nums


def get(s, url):
    global n_req
    wait = 600
    while True:
        try:
            r = s.get(url, timeout=180)
        except requests.RequestException as e:
            log("network", type(e).__name__, "retry in 300s"); time.sleep(300); continue
        n_req += 1
        if r.status_code in (403, 429, 503) or "error code: 1015" in r.text[:200]:
            log("blocked", r.status_code, f"backing off {wait}s"); time.sleep(wait); wait = min(wait * 2, 3600); continue
        time.sleep(PAUSE)
        if n_req % COOL_EVERY == 0:
            time.sleep(COOL)
        return r


have = hcpa_numbers()
ONLY_UNCLEAR = "--only-unclear" in sys.argv
if ONLY_UNCLEAR:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from address_match import Index
    IX = Index(f"{H}/raw/situs/hcpa_situs.json.gz")
todo, later = [], []
for p in sorted(glob.glob(f"{D}/export/*.csv")):
    for r in csv.DictReader(open(p)):
        n = (r.get("Record Number") or "").strip().upper()
        if not n or "TMP-" in n or n in have or n.startswith(SKIP_PREFIX) or SKIP_TYPE.search(r.get("Record Type") or ""):
            continue
        if os.path.exists(f"{D}/detail/{n}.html.gz"):
            continue
        if ONLY_UNCLEAR and IX.match(r.get("Address"))[1] == "matched":
            continue  # linked by address; the record page is fetched only when the address is unclear
        d = r.get("Date") or "01/01/1900"
        key = (d[6:10] + d[0:2] + d[3:5], n)
        (later if LATER.search(r.get("Record Type") or "") else todo).append(key)
todo = [n for _, n in sorted(set(todo), reverse=True)] + [n for _, n in sorted(set(later), reverse=True)]  # newest first
log("HCPA numbers", len(have), "to fetch", len(todo))
s = requests.Session(); s.headers["User-Agent"] = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"
done = 0
for n in todo:
    url = f"https://aca-prod.accela.com/{AG}/Cap/GlobalSearchResults.aspx?QueryText={n}"
    r = get(s, url)
    if "CapDetail" not in r.url:  # several records share the prefix: open the exact one from the result list
        link = None
        for a in BeautifulSoup(r.text, "html.parser").find_all("a", href=re.compile("CapDetail")):
            if a.get_text(strip=True).upper() == n:
                link = requests.compat.urljoin(r.url, a["href"]); break
        if not link:
            log("record not found", n); continue
        r = get(s, link)
    if n not in r.text.upper():
        log("record page mismatch", n, r.url[:120]); continue
    soup = BeautifulSoup(r.text, "html.parser")
    main = soup.find(id="ctl00_PlaceHolderMain_dvContent") or soup.find(id="mainContent") or soup.body
    for t in main.find_all(["script", "style"]):
        t.decompose()
    tmp = f"{D}/detail/{n}.html.gz.tmp"
    with gzip.open(tmp, "wt") as g:
        g.write(f"<!-- {r.url} fetched {datetime.datetime.utcnow().isoformat()}Z -->\n" + str(main))
    os.replace(tmp, f"{D}/detail/{n}.html.gz")
    done += 1
    if done % 250 == 0:
        log("fetched", done, "of", len(todo), "requests", n_req)
log("DONE", done)
