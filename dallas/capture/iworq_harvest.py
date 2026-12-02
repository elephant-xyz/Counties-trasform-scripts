"""Sunnyvale iWorQ permit harvest in its own browser: a person clicks Search, the script pages through the results.

The Search button runs an invisible Google reCAPTCHA (onCaptchaSubmit). This script never clicks Search, submits the
form, calls the callback or touches the reCAPTCHA: it only pre-fills "Search by: Permit Date" and the two dates
(ISO values, so the day-first date box cannot swap them), then waits for the person to click Search in the window.
After that it follows the result page links (?page=N, the same URLs the links carry), one page every PACE seconds,
and writes each page to disk with a manifest line (scripts/iworq_capture.py layout).

It stops paging at the first page that is not a 200 with rows (the portal answered HTTP 202 after ~18 fast pages on
2026-11-28; it answers 403 without a US connection). It does not retry or work around that: it waits until the person
runs Search again in the window, then continues from the first missing page. Resumable across runs: pages already in
captures/permits/sunnyvale/manifest.jsonl for the same search are skipped.

Usage: iworq_harvest.py <screen 600|603> <start YYYY-MM-DD> <end YYYY-MM-DD> [pace seconds, default 6]
  e.g. iworq_harvest.py 600 1990-01-01 2024-07-10      (continue the first search from page 20)
       iworq_harvest.py 600 2024-07-11 2024-10-07
       iworq_harvest.py 600 1900-01-01 1989-12-31
       iworq_harvest.py 603 2024-10-07 2026-11-28
"""
import os, sys, time, datetime, urllib.parse
from playwright.sync_api import sync_playwright

sys.path.insert(0, os.path.dirname(__file__))
from iworq_capture import save_page, done_pages

WD = os.environ["DALLAS_WORKDIR"]
PROFILE = f"{WD}/work/iworq-profile"
BASE = "https://portal.iworq.net/SUNNYVALE/permits"
FIELD = "permit_dt_range"

PARSE = r"""() => { const seen={};
 const hdr=[...document.querySelectorAll('table thead th')].map(t=>{let h=t.textContent.trim();seen[h]=(seen[h]||0)+1;return seen[h]>1?h+' '+seen[h]:h});
 const keep=hdr.filter(h=>!['Request An Inspection','View'].includes(h));
 const rows=[...document.querySelectorAll('table tbody tr')].map(r=>{const c=[...r.querySelectorAll('td,th')].map(td=>td.textContent.replace(/\s+/g,' ').trim());
   const o={};hdr.forEach((h,i)=>{if(keep.includes(h)&&(c[i]||'')!==''&&c[i]!=='—')o[h]=c[i]});
   const v=r.querySelector('a[href*="/permit/"]');if(v)o.view_url=v.href;return o}).filter(o=>o['Permit #']);
 const last=Math.max(0,...[...document.querySelectorAll('.pagination a, .pagination span')].map(a=>+a.textContent.trim()).filter(n=>n));
 return {headers:hdr,rows,last}; }"""

PREFILL = r"""([f,s,e]) => { const sel=document.querySelector('select[name=searchField]'); sel.value=f;
 sel.dispatchEvent(new Event('change',{bubbles:true})); if(window.jQuery&&jQuery(sel).selectpicker) try{jQuery(sel).selectpicker('refresh')}catch(x){}
 for (const [n,v] of [['startDate',s],['endDate',e]]) { const i=document.querySelector(`input[name=${n}]`); if(i){i.value=v; i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true}));} }
 return [sel.value, ...[...document.querySelectorAll('input[name=startDate],input[name=endDate]')].map(i=>i.value)]; }"""


def log(*a):
    print(datetime.datetime.now().strftime("%H:%M:%S"), *a, flush=True)


def qs(url):
    return dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query, keep_blank_values=True))


def is_results(url, scr, start, end):
    q = qs(url)
    return (f"/permits/{scr}" in url and q.get("g-recaptcha-response") and q.get("searchField") == FIELD
            and q.get("startDate") == start and q.get("endDate") == end)


def wait_for_search(page, scr, start, end):
    """Pre-fill the form and wait until the person has clicked Search and results for this window are shown."""
    try:
        page.goto(f"{BASE}/{scr}", timeout=90000)
        shown = page.evaluate(PREFILL, [FIELD, start, end])
        log("pre-filled", shown)
    except Exception as e:
        log("could not pre-fill (set Search by: Permit Date and the dates by hand):", str(e)[:120])
    n = 0
    while True:
        if is_results(page.url, scr, start, end) and page.query_selector("table tbody tr"):
            r = page.evaluate(PARSE)
            if r["rows"]:
                return r
        if n % 12 == 0:
            log(f"waiting: in the Chromium window, check the VPN is on, then click Search "
                f"(Permit Date {start} .. {end} on screen {scr})")
        n += 1
        time.sleep(5)


def main():
    scr, start, end = sys.argv[1], sys.argv[2], sys.argv[3]
    pace = float(sys.argv[4]) if len(sys.argv) > 4 else 6.0
    search = {"portal": scr, "searchField": FIELD, "startDate": start, "endDate": end}
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(PROFILE, headless=False, viewport={"width": 1300, "height": 950})
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.set_default_timeout(120000)
        while True:
            first = wait_for_search(page, scr, start, end)
            token_url = page.url
            q = qs(token_url)
            cur = int(q.get("page") or 1)
            last = first["last"] or cur
            have = done_pages(scr, FIELD, start, end)
            if cur not in have:
                save_page({**search, "page": cur, "last_page": last, "headers": first["headers"], "rows": first["rows"],
                           "fetched_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")})
                have.add(cur)
            todo = [n for n in range(1, last + 1) if n not in have]
            log(f"search shows {last} pages; {len(have)} saved, {len(todo)} to fetch")
            if not todo:
                break
            stopped = False
            for n in todo:
                time.sleep(pace)
                url = token_url.split("&page=")[0].split("?page=")[0]
                url = url + ("&" if "?" in url else "?") + f"page={n}"
                resp = page.goto(url, timeout=90000)
                status = resp.status if resp else None
                r = page.evaluate(PARSE) if status == 200 else {"rows": []}
                if status != 200 or not r["rows"] or not is_results(page.url, scr, start, end):
                    log(f"page {n}: HTTP {status}, {len(r['rows'])} rows, at {page.url.split('?')[0]} -> stopped paging")
                    stopped = True
                    break
                save_page({**search, "page": n, "last_page": r["last"] or last, "headers": r["headers"], "rows": r["rows"],
                           "fetched_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")})
                if n % 10 == 0:
                    log(f"page {n}/{last}")
            if not stopped:
                if not [n for n in range(1, last + 1) if n not in done_pages(scr, FIELD, start, end)]:
                    break
        log(f"screen {scr} {start}..{end}: all pages saved")
        ctx.close()


if __name__ == "__main__":
    main()
