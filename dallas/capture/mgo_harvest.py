"""Irving MGO Connect permit harvest through the customer-portal search grid, in its own browser.

Why a browser: the search API (api.mgoconnect.org/api/v3/cp/project/search-projects) is
CSRF-protected, and the grid caps a search at 35 days and needs a Designation. The script fills
the search form like a person (Designation, Created After/Before, Search, Next page) in 30-day
windows from 2015-01-01 and writes each window's rows straight to disk. No download dialogs.

Sign-in: the first run opens a Chromium window; sign in to MGO Connect there yourself and pick
Jurisdiction = Irving, Project Type = Permits and Inspections. The session is kept in
work/mgo-profile so later runs start signed in. If the session expires, the script waits for you
to sign in again and resumes.

Output: captures/permits/irving-mgo/windows/<designation>-<YYYY-MM-DD>.json (non-empty windows),
        captures/permits/irving-mgo/manifest.jsonl (every window, incl. empty, with sha256).
Resumable: windows already in the manifest with complete=true are skipped.

Usage: mgo_harvest.py [designation ...]     (default: all but Residential)
"""
import json, os, sys, time, hashlib, datetime
from playwright.sync_api import sync_playwright

WD = os.environ["DALLAS_WORKDIR"]
OUT = f"{WD}/captures/permits/irving-mgo"
PROFILE = f"{WD}/work/mgo-profile"
URL = "https://www.mgoconnect.org/cp/search"
ALL = ["Residential", "Commercial", "Multi-Family", "Miscellaneous", "Fire Prevention", "Capital Improvement", "Police"]
START, END = datetime.date(2015, 1, 1), datetime.date(2026, 11, 27)
SOURCE = "MGO Connect customer portal search grid (signed-in team account), Irving JID 245, Permits and Inspections"

JS = r"""() => { const sleep=ms=>new Promise(r=>setTimeout(r,ms));
window._mgo={
 async setDesignation(name){ const dd=document.querySelector('[aria-label="Designation"]'); dd.click(); await sleep(800);
   const opt=[...document.querySelectorAll('[role=option]')].find(o=>o.innerText.trim()===name); if(!opt) throw new Error('no option '+name);
   opt.click(); await sleep(500); document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
   return (dd.innerText||'').trim(); },
 setDate(ph,v){ const i=document.querySelector(`input[placeholder="${ph}"]`); i.focus(); i.value=v; i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true})); i.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); i.blur(); },
 async setRange(after,before){ for(let k=0;k<3;k++){ this.setDate('Created After',''); this.setDate('Created Before',''); await sleep(200); this.setDate('Created After',after); await sleep(200); this.setDate('Created Before',before); await sleep(300); const u=[...document.querySelectorAll('input[placeholder^=Created]')].map(i=>i.value); if(u[0]===after&&u[1]===before) return true; } return false; },
 total(){ return +((document.body.innerText.match(/of ([\d,]+) entries/)||[0,'-1'])[1].replace(/,/g,'')); },
 rows(){ return [...document.querySelectorAll('tbody tr')].map(r=>[...r.querySelectorAll('td')].map(td=>td.innerText.trim())).filter(r=>r.length>=11).map(r=>({project_number:r[2],project_name:r[3],work_type:r[4],status:r[5],address:r[6],unit:r[7],designation:r[8],created:r[9],parcel_number:r[10]})); },
 async window(desig,after,before){ if(!(await this.setRange(after,before))) throw new Error('dates changed to '+[...document.querySelectorAll('input[placeholder^=Created]')].map(i=>i.value).join('..'));
   [...document.querySelectorAll('button')].find(b=>b.innerText.trim()==='Search').click(); await sleep(5000);
   for(let w=0;w<20 && document.querySelector('.p-datatable-loading-overlay, .loader, .p-progress-spinner');w++) await sleep(1000);
   const total=this.total(); let all=[]; let guard=0;
   while(true){ all=all.concat(this.rows()); const nx=document.querySelector('.p-paginator-next'); if(!nx||nx.disabled||nx.classList.contains('p-disabled')||all.length>=total||guard++>60) break; nx.click(); await sleep(3500); }
   const uniq=[...new Map(all.map(r=>[r.project_number+'|'+r.created+'|'+r.address,r])).values()];
   return {designation:desig,created_after:after,created_before:before,total_shown:total,rows:uniq,fetched_at:new Date().toISOString()}; }
}; return true; }"""


def log(*a):
    print(datetime.datetime.now().strftime("%H:%M:%S"), *a, flush=True)


def windows():
    d = START
    while d <= END:
        yield d, min(d + datetime.timedelta(days=29), END)
        d += datetime.timedelta(days=30)


def mdy(d):
    return d.strftime("%m/%d/%Y")


def slug(s):
    return "".join(c if c.isalnum() else "-" for c in s.lower())


def ready(page):
    """Signed in, on the search page, with Irving / Permits and Inspections selected."""
    try:
        t = page.inner_text("body", timeout=5000)
    except Exception:
        return False
    return "Current Jurisdiction:" in t and "Irving" in t and "Permits and Inspections" in t and "Created After" in page.content()


def wait_ready(page):
    if not ready(page):
        try:
            page.goto(URL, timeout=60000)
        except Exception:
            pass
        time.sleep(8)
    n = 0
    while not ready(page):
        if n % 12 == 0:
            log("waiting: sign in to MGO Connect in the Chromium window, choose Irving / Permits and Inspections, open Search")
        n += 1
        time.sleep(5)
        if n % 24 == 0 and "cp/search" not in page.url and "login" not in page.url.lower():
            try:
                page.goto(URL, timeout=60000)
            except Exception:
                pass
    page.evaluate(JS)
    log("ready")


def main():
    des_list = sys.argv[1:] or ALL[1:]
    os.makedirs(f"{OUT}/windows", exist_ok=True)
    manp = f"{OUT}/manifest.jsonl"
    done = set()
    if os.path.exists(manp):
        for l in open(manp):
            m = json.loads(l)
            if m.get("complete"):
                done.add((m["designation"], m["after"]))
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(PROFILE, headless=False, viewport={"width": 1400, "height": 1000})
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.set_default_timeout(600000)
        page.goto(URL, timeout=90000)
        wait_ready(page)
        for des in des_list:
            todo = [w for w in windows() if (des, w[0].isoformat()) not in done]
            log(des, "windows to fetch", len(todo))
            cur_des = None
            for a, b in todo:
                for attempt in range(4):
                    try:
                        if cur_des != des:
                            shown = page.evaluate("d=>window._mgo.setDesignation(d)", des)
                            if shown != des:
                                raise RuntimeError(f"designation shows {shown!r}")
                            cur_des = des
                        r = page.evaluate("([d,a,b])=>window._mgo.window(d,a,b)", [des, mdy(a), mdy(b)])
                        break
                    except Exception as e:
                        log(f"  {des} {a}: {str(e)[:150]} (attempt {attempt + 1})")
                        cur_des = None
                        time.sleep(10)
                        try:
                            page.goto(URL, timeout=90000)
                        except Exception:
                            pass
                        time.sleep(8)
                        wait_ready(page)
                else:
                    log(f"  giving up on {des} {a}; rerun to retry")
                    continue
                ent = {"designation": des, "after": a.isoformat(), "before": b.isoformat(), "total_shown": r["total_shown"],
                       "rows": len(r["rows"]), "complete": len(r["rows"]) == r["total_shown"], "fetched_at": r["fetched_at"]}
                if r["rows"]:
                    body = json.dumps({"source": SOURCE, **r}).encode()
                    fn = f"windows/{slug(des)}-{a.isoformat()}.json"
                    open(f"{OUT}/{fn}", "wb").write(body)
                    ent.update(file=fn, sha256=hashlib.sha256(body).hexdigest(), bytes=len(body))
                with open(manp, "a") as f:
                    f.write(json.dumps(ent) + "\n")
                if not ent["complete"]:
                    log(f"  {des} {a}: {ent['rows']} rows of {ent['total_shown']} shown")
                time.sleep(1.5)
            log(des, "finished")
        ctx.close()
    log("all done")


if __name__ == "__main__":
    main()
