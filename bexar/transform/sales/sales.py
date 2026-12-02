"""Sales gap levers (Atlas 215): Clerk deeds joined by legal description or grantee name, TDHCA manufactured-home
transfers, and the merge into the published properties (gapfill_classify.mjs is its JS part).
usage: sales.py <subcommand> <args>"""
import sys
import types


def _ns(d):
    """A library section's names as attributes (what `import <section>` gave before)."""
    return types.SimpleNamespace(**{k: v for k, v in d.items() if not k.startswith('__')})


# ---- legal_keys (library): was legal_keys.py
def _lib_legal_keys():
    # Parse BCAD legal descriptions into (kind, number, block, lot) and (subdivision, block, lot) keys; whole lots only.
    import re,duckdb,collections,json,pickle
    LEG=re.compile(r'^\s*(NCB|CB)\s*:?\s*(\w+(?:-\d+)?)\s*(?:\(([^)]*)\)?)?\s*,?\s*(?:BLK|BLOCK)\s*:?\s*(\w+)\s*,?\s*LOT\s*:?\s*([0-9A-Z]+(?:\s*(?:&|,|AND|THRU|-)\s*[0-9A-Z]+)*)\s*(.*)$')
    PARTIAL=re.compile(r'\b(FT|FEET|IRR|PT|PTS|PART|TRI|EXC|EXCEPT|UND|UNDIVIDED|INT|AC\b|ACRE)')
    def norm(x): x=(x or '').strip().upper().lstrip('0'); return x or '0'
    def lots(s):
        out=set()
        s=re.sub(r'\s*THRU\s*','-',s)
        for p in re.split(r'[,&]|\s+AND\s+|\s+',s):
            p=p.strip(' .')
            if not p: continue
            m=re.fullmatch(r'(\d+)-(\d+)',p)
            if m:
                a,b=map(int,m.groups())
                if 0<=b-a<=50: out.update(str(i) for i in range(a,b+1))
                continue
            if re.fullmatch(r'\d+[A-Z]?',p): out.add(norm(p))
            else: return None
        return out or None
    def subnorm(s):
        s=(s or '').upper()
        s=re.sub(r'\b(UNIT|UT|NO|SUBDIVISION|SUBD|THE)\b|#','',s); s=re.sub(r'\bPHASE\b','PH',s)
        s=re.sub(r'[^A-Z0-9]','',s); return s
    def parse(legal):
        U=re.sub(r'\s+',' ',(legal or '').upper())
        m=LEG.match(U)
        if not m: return None
        kind,num,sub,blk,lot,rest=m.groups()
        if PARTIAL.search(lot+' '+rest[:40]): return None
        ls=lots(lot)
        if not ls: return None
        return dict(kind=kind,num=norm(num),sub=subnorm(sub) if sub else None,blk=norm(blk),lots=sorted(ls))
    def _main():
        c=duckdb.connect('/tmp/bx/bx.duckdb',read_only=True)
        owners=collections.defaultdict(set); subowners=collections.defaultdict(set); parsed={}
        for pid,legal in c.sql("select pid, legal from p").fetchall():
            k=parse(legal)
            if not k: continue
            parsed[pid]=k
            for l in k['lots']:
                owners[(k['kind'],k['num'],k['blk'],l)].add(pid)
                if k['sub']: subowners[(k['sub'],k['blk'],l)].add(pid)
        ns={r[0] for r in c.sql("select pid from ns").fetchall()}
        cls=dict(c.sql("select pid,cls from nosale_c").fetchall())
        ok={p for p in ns if p in parsed and all(owners[(parsed[p]['kind'],parsed[p]['num'],parsed[p]['blk'],l)]=={p} for l in parsed[p]['lots'])}
        print('all parsed',len(parsed),'gap parsed',sum(1 for p in ns if p in parsed),'gap unique-key',len(ok))
        print(collections.Counter(cls[p] for p in ok))
        pickle.dump(dict(parsed=parsed,owners=dict(owners),subowners=dict(subowners),ok=ok),open('/tmp/bx/legal_keys.pkl','wb'))
    return _ns(locals())


legal_keys = _lib_legal_keys()


# ---- grantee_index (library): was grantee_index.py
def _lib_grantee_index():
    import os
    # Grantee-name lever, step 1: index Clerk deed legals by normalized subdivision for the target subdivisions.
    # usage: python3 -I sales.py grantee-index <pages.tgz> <targets.txt> <out.jsonl>
    import sys, json, gzip, tarfile, re, zlib
    subnorm, norm = legal_keys.subnorm, legal_keys.norm
    import duckdb

    SUBP = re.compile(r'\(([^)]{3,})\)?')
    BLK = re.compile(r'\b(?:BLOCK|BLK)\s*:?\s*([0-9A-Z]+)\b')
    LOT = re.compile(r'\bLOT\s*:?\s*([0-9A-Z]+)\b')


    def target_key(legal):
        """Loose parse of a BCAD legal: (subdivision, block, lot); any part may be None."""
        U = re.sub(r'\s+', ' ', (legal or '').upper())
        m = SUBP.search(U)
        sub = subnorm(m.group(1)) if m else None
        b = BLK.search(U); l = LOT.search(U)
        return sub or None, norm(b.group(1)) if b else None, norm(l.group(1)) if l else None


    def lotset(s):
        out = set()
        for p in re.split(r'[,&]|\s+AND\s+|\s+', (s or '').upper()):
            p = p.strip(' .')
            m = re.fullmatch(r'(\d+)-(\d+)', p)
            if m:
                a, b = map(int, m.groups())
                if 0 <= b - a <= 200: out.update(str(i) for i in range(a, b + 1))
            elif re.fullmatch(r'\d+[A-Z]?', p): out.add(norm(p))
        return out


    def _main():
        tgz, targets, outp = sys.argv[1:4]
        c = duckdb.connect('/tmp/bx/bx.duckdb', read_only=True)
        tids = set(open(targets).read().split())
        subs = set()
        for pid, legal in c.sql("select pid, legal from ns").fetchall():
            if pid in tids:
                s, _, _ = target_key(legal)
                if s: subs.add(s)
        print('target subdivisions', len(subs), flush=True)

        def docs(o):
            st = [o]
            while st:
                o = st.pop()
                if isinstance(o, dict):
                    if 'legals' in o and 'docType' in o: yield o
                    else: st.extend(o.values())
                elif isinstance(o, list): st.extend(o)

        out = open(outp, 'w'); n = 0
        t = tarfile.open(tgz, 'r|gz')
        try:
            for m in t:
                if not m.name.endswith('.json.gz') or '/._' in m.name or 'pages/' not in m.name: continue
                for d in docs(json.loads(gzip.decompress(t.extractfile(m).read()))):
                    if d.get('docType') != 'DEED': continue
                    for lg in d.get('legals') or []:
                        if not isinstance(lg, dict): continue
                        dn = (lg.get('developmentName') or '').strip()
                        if not dn: continue
                        s = subnorm(dn)
                        if s not in subs: continue
                        out.write(json.dumps(dict(sub=s, blk=norm(lg.get('block')) if lg.get('block') else None,
                                                  lots=sorted(lotset(str(lg.get('lot') or ''))), doc=d.get('documentNumber'),
                                                  rec=d.get('recordedDate'), inst=d.get('instrumentDate'),
                                                  grantee=[g for g in d.get('grantee') or [] if g],
                                                  grantor=[g for g in d.get('grantor') or [] if g])) + '\n')
                        n += 1
        except (tarfile.ReadError, EOFError, OSError, zlib.error) as e:
            print('truncated', str(e)[:200])
        print('legal rows', n)
    return _ns(locals())


grantee_index = _lib_grantee_index()


# ---- clerk-legal-join: was clerk_legal_join.py
def cmd_clerk_legal_join():
    import os
    # Offline join: raw publicsearch pages tarball -> #197 properties by full legal (NCB/CB + blk + lot, and subdivision + blk + lot).
    # One-to-one: a key must belong to exactly one #197 property. Holdout: properties whose Clerk deeds are already linked by instrument.
    # usage: python3 -I sales.py clerk-legal-join <pages.tgz> <out.json>
    import sys,json,gzip,tarfile,re,collections,pickle,zlib
    parse, norm, lots, subnorm = legal_keys.parse, legal_keys.norm, legal_keys.lots, legal_keys.subnorm
    K=pickle.load(open('/tmp/bx/legal_keys.pkl','rb'))
    parsed,owners,subowners=K['parsed'],K['owners'],K['subowners']
    import duckdb
    c=duckdb.connect('/tmp/bx/bx.duckdb',read_only=True)
    gap={r[0] for r in c.sql("select pid from ns").fetchall()}
    # holdout: props with instrument-linked Clerk deeds -> set of docNumbers
    linked=collections.defaultdict(set)
    for (dn,links) in c.sql("select docNumber, cast(links as varchar) from clerk where links is not null").fetchall():
        for p in json.loads(links): linked[p].add(dn)
    hold=set(sorted(p for p in linked if p in parsed)[::50])  # ~2% of linked parsed props
    want=gap|hold
    def uniq_key(k): return owners.get(k)
    def docs(o):
        st=[o]
        while st:
            o=st.pop()
            if isinstance(o,dict):
                if 'legals' in o and 'docType' in o: yield o
                else: st.extend(o.values())
            elif isinstance(o,list): st.extend(o)
    SUBRE=re.compile(r'NAME:\s*(.*?)\s+(?:LOT|BLOCK|NCB|CB|UNIT)\b')
    hits=collections.defaultdict(dict); ndocs=0; pages=0; trunc=None
    t=tarfile.open(sys.argv[1],'r|gz')
    try:
        for m in t:
            if not m.name.endswith('.json.gz') or '/._' in m.name or 'pages/' not in m.name: continue
            pages+=1
            for d in docs(json.loads(gzip.decompress(t.extractfile(m).read()))):
                if d.get('docType')!='DEED': continue
                ndocs+=1
                for lg in d.get('legals') or []:
                    if not isinstance(lg,dict): continue
                    ls=lots(str(lg.get('lot') or ''))
                    if not ls: continue
                    blk=norm(lg.get('block')); cands=set(); via=None
                    for kind,key in (('NCB','block2'),('CB','block3')):
                        if lg.get(key):
                            for l in ls:
                                o=owners.get((kind,norm(lg[key]),blk,l))
                                if o and len(o)==1: cands|=o; via='ncb'
                    dn_=(lg.get('developmentName') or '').strip().upper()
                    sm=re.match(r'(.+)',dn_) if dn_ else SUBRE.search((lg.get('description') or '').upper())
                    if sm and not cands:
                        for l in ls:
                            o=subowners.get((subnorm(sm.group(1)),blk,l))
                            if o and len(o)==1: cands|=o; via='sub'
                    for p in cands & want:
                        # cross-check subdivision when both sides have one
                        ps=parsed[p].get('sub')
                        if via=='ncb' and ps and sm and subnorm(sm.group(1)) and subnorm(sm.group(1))[:8]!=ps[:8]: continue
                        g=d.get('grantee') or []; gr=d.get('grantor') or []
                        hits[p][d.get('documentNumber')]=dict(rec=d.get('recordedDate'),inst=d.get('instrumentDate'),grantee=g[:3],grantor=gr[:3],via=via,legal=(lg.get('description') or '')[:160])
    except (tarfile.ReadError,EOFError,OSError,zlib.error) as e: trunc=str(e)[:200]
    H={p:v for p,v in hits.items() if p in hold}
    tp=sum(1 for p,v in H.items() for dn in v if dn in linked[p]); fp_docs=sum(1 for p,v in H.items() for dn in v if dn not in linked[p])
    G={p:v for p,v in hits.items() if p in gap}
    res=dict(pages=pages,deeds=ndocs,truncated=trunc,holdout_props=len(hold),holdout_props_hit=len(H),holdout_docs_confirmed=tp,holdout_docs_unconfirmed=fp_docs,
             gap_props_hit=len(G),gap_by_via=collections.Counter(min(x['via'] for x in v.values()) for v in G.values()))
    json.dump(dict(summary=res,gap_hits=G,holdout_hits=H,holdout_linked={p:sorted(linked[p]) for p in H}),open(sys.argv[2],'w'))
    print(json.dumps(res,indent=1))


# ---- grantee-match: was grantee_match.py
def cmd_grantee_match():
    import os
    # Grantee-name lever, step 2: match target new-plat lots to Clerk deeds by subdivision + grantee/owner name.
    # usage: python3 -I sales.py grantee-match <targets.txt> <owners.jsonl>[,<owners2.jsonl>...] <out.json> [holdout]
    import sys, json, re, collections, datetime
    target_key = grantee_index.target_key
    import duckdb

    STOP = {'AND','JR','SR','II','III','EST','OF','THE','LLC','INC','ET','AL','UX','TRUST','TR','TRUSTEE','LP','LTD','TEXAS','HOMES','HOME','CO','COMPANY','SAN','ANTONIO','CITY','COUNTY','INVESTMENTS','INVESTMENT','PROPERTIES','PROPERTY','HOLDINGS','GROUP','REAL','ESTATE','BANK','CHURCH','PARTNERS','DEVELOPMENT','LAND','RANCH','ASSOCIATION','FUND','CAPITAL','MANAGEMENT','REVOCABLE','LIVING','FAMILY','NATIONAL','SERIES','USA','AMERICA','FIRST','HOUSING','AUTHORITY'}
    def toks(s): return {t for t in re.sub(r'[^A-Z ]', ' ', (s or '').upper()).split() if len(t) > 2 and t not in STOP}
    def dt(s):
        for f in ('%m/%d/%Y',):
            try: return datetime.datetime.strptime((s or '').strip(), f)
            except Exception: pass
        return None
    CUT = datetime.datetime(2025, 1, 1)

    targets, ownp, outp = sys.argv[1], sys.argv[2], sys.argv[3]
    c = duckdb.connect('/tmp/bx/bx.duckdb', read_only=True)
    tids = set(open(targets).read().split())
    own = {}
    for f in ownp.split(','):
        for l in open(f):
            r = json.loads(l); own[r['pid']] = r
    # key uniqueness across every #197 property
    keys = {}; kcount = collections.Counter(); fam = collections.defaultdict(set); udi = set()
    for pid, legal in c.sql("select pid, legal from p").fetchall():
        k = target_key(legal)
        if all(k): kcount[k] += 1; fam[k].add(pid)
        if 'UNDIVIDED' in (legal or '').upper(): udi.add(pid)
        if pid in tids: keys[pid] = k
    linked_other = collections.defaultdict(set)
    for dn, links in c.sql("select docNumber, cast(links as varchar) from clerk where links is not null").fetchall():
        for p in json.loads(links): linked_other[dn].add(p)
    idx = collections.defaultdict(list)
    for l in open('/tmp/bx/grantee_idx.jsonl'):
        r = json.loads(l); idx[r['sub']].append(r)

    stat = collections.Counter(); hits = {}
    for p in sorted(tids):
        k = keys.get(p)
        if not k or not all(k): stat['no_full_key'] += 1; continue
        family = fam[k]; via = 'unique_key'
        if kcount[k] != 1:
            if not (family & udi): stat['key_not_unique'] += 1; continue
            via = 'udi_family'
        o = own.get(p)
        if not o or o.get('status') not in (200, None) and not o.get('owner_full_name'): stat['no_owner'] += 1; continue
        if (o.get('conf') or o.get('confidential_flag')) == 'T': stat['confidential'] += 1; continue
        name = o.get('owner') or o.get('owner_full_name')
        bt = toks(name); need = min(2, len(bt))
        if not need: stat['owner_no_tokens'] += 1; continue
        s, b, lot = k
        ok = {}
        for r in idx.get(s, []):
            if r['blk'] != b or lot not in r['lots']: continue
            if all(re.fullmatch(r'(THE )?PUBLIC', g.strip().upper()) for g in r['grantee']) or not r['grantee']: continue  # dedication, not a sale
            if linked_other.get(r['doc']) and not (linked_other[r['doc']] & family): continue
            ge = any(len(bt & toks(g)) >= need for g in r['grantee'])
            gr = (dt(r['rec']) or CUT) >= CUT and any(len(bt & toks(g)) >= need for g in r['grantor'])
            if ge or gr: ok[r['doc']] = dict(rec=r['rec'], inst=r['inst'], grantee=r['grantee'][:3], grantor=r['grantor'][:3], role='grantee' if ge else 'grantor_recent', lots=len(r['lots']), via=via)
        if not ok: stat['no_deed'] += 1; continue
        stat['hit'] += 1; hits[p] = dict(owner=name, key=k, via=via, deeds=ok)
    print(dict(stat))
    json.dump(hits, open(outp, 'w'))


# ---- mh-match: was mh_match.py
def cmd_mh_match():
    # Match #197 no-sale properties to TDHCA MH ownership records by HUD label/seal (exact), report link rate.
    import duckdb,glob,zipfile,io,csv,re,collections,json,sys
    c=duckdb.connect('/tmp/bx/bx.duckdb')
    rows=[]
    for z in sorted(glob.glob('/tmp/bx/tdhca/*.zip')):
        with zipfile.ZipFile(z) as zf:
            for n in zf.namelist():
                for r in csv.DictReader(io.TextIOWrapper(zf.open(n),encoding='latin1')):
                    rows.append(r)
    print('tdhca rows',len(rows))
    lab=collections.defaultdict(list)
    for r in rows:
        for k in ('Label1','Label2','Label3'):
            v=(r.get(k) or '').strip().upper().replace(' ','')
            if v: lab[v].append(r)
    ns=c.sql("select pid, legal, situs, property_type, property_usage_type from ns").fetchall()
    LRE=re.compile(r'LABEL\s*(?:#|NO\.?|NUMBER)?\s*:?\s*#?\s*([A-Z]{3}\s?\d{6,7})')
    labowners=collections.defaultdict(set)
    for pid,legal in c.sql("select pid, legal from p").fetchall():
        for x in LRE.findall((legal or '').upper()): labowners[x.replace(' ','')].add(pid)
    haslab=0; hits={}; shared=0
    for pid,legal,situs,pt,use in ns:
        ls=[x.replace(' ','') for x in LRE.findall((legal or '').upper())]
        if not ls: continue
        haslab+=1
        if any(labowners[l]!={pid} for l in ls): shared+=1; continue  # one-to-one: label cited by exactly this property
        m=[r for l in ls for r in lab.get(l,[])]
        if m: hits[pid]=dict(labels=ls,situs=situs,legal=legal,recs=[{k:r[k] for k in ('CertNum','CertDate','SaleDate','OwnerName','SellerName','Loc_Addr1','Loc_City','Label1','Serial1','Election_Type','Cert_Status','Issue_Date')} for r in m])
    print('nosale with label',haslab,'label shared with another property',shared,'hit',len(hits))
    dated=sum(1 for h in hits.values() if any(re.match(r'\d\d/\d\d/\d{4}',r['SaleDate'] or '') for r in h['recs']))
    print('hit with a sale date',dated)
    json.dump(hits,open('/tmp/bx/mh_hits.json','w'))
    # Fallback for mobile-home rows without a label hit: TDHCA location address = #197 situs (number + street), unique both ways.
    def akey(s):
        s=(s or '').upper().split(',')[0]; s=re.sub(r'\b(LOT|SPACE|SP|UNIT|#)\s*\S+','',s); s=re.sub(r'[^A-Z0-9 ]',' ',s)
        t=s.split(); return ' '.join(t[:3]) if t and t[0].isdigit() and len(t)>1 else None
    byaddr=collections.defaultdict(list)
    for r in rows:
        k=akey(r.get('Loc_Addr1'))
        if k: byaddr[k].append(r)
    mh=c.sql(r"select pid, ns.situs, ns.legal from nosale_c join ns using(pid) where nosale_c.cls='mobile_home_or_park_space'").fetchall()
    sit_count=collections.Counter(akey(s) for (s,) in c.sql("select unnormalized_address from '/tmp/bx/address.parquet' where source_http_request like '%hgo.harrisgovern%'").fetchall())
    ahits={}
    for pid,situs,legal in mh:
        if pid in hits: continue
        k=akey(situs)
        if not k or sit_count[k]!=1: continue
        recs=byaddr.get(k)
        if recs and len({(r.get('Label1') or r.get('Serial1')) for r in recs})==1:
            ahits[pid]=dict(labels=[],situs=situs,legal=legal,recs=[{x:r[x] for x in ('CertNum','CertDate','SaleDate','OwnerName','SellerName','Loc_Addr1','Loc_City','Label1','Serial1','Election_Type','Cert_Status','Issue_Date')} for r in recs])
    print('address-fallback hits',len(ahits))
    json.dump(ahits,open('/tmp/bx/mh_addr_hits.json','w'))


# ---- gapfill-merge: was gapfill_merge.py
def cmd_gapfill_merge():
    """Gap fill step 2: add the staged gap sales (Clerk legal / grantee deeds, TDHCA MH transfers) and the 4 UDI accounts'
BCAD 2026 tax to the unpacked #197 property ZIPs, in the Clerk handler's and BCAD transform's own file shapes.

* Clerk deeds: each staged instrument is looked up in the Clerk results pages (bexar-clerk-pages.tgz) and written as
  clerk-handler.zip's handler.js writes a linked row: sales_history (instrument date, Trustee sale type), deed
  (instrument, book/volume/page, deed type from the OCR title), file (Clerk doc URL) and grantee person/company, all
  with the results-page request (recordedDateRange = the page's recorded day, its offset). Titles and party names go
  through handler.js itself (gapfill_classify.mjs).
* TDHCA: sales_history (sale date) with the exact download_title_count.jsp POST of the sale's six-month window as the
  request; the buyer as person/company when unambiguous. No price, no deed (TDHCA records no instrument).
* UDI tax: the BCAD transform (../../scripts/data_extractor.js) is run on the staged 2026 detail capture and
  only its tax, tax_jurisdiction and tax_exemption files and their relationships are kept.
Every new sale or tax gets property_has_sales_history / property_has_tax from the property, as the merge does.
usage: sales.py gapfill-merge <zips in> <pages dir> <staged dir> <out dir>   (writes <out dir>/zips, report.json)
"""
    import collections, datetime, glob, gzip, json, os, re, shutil, subprocess, sys, tempfile, urllib.parse, zipfile

    ZIP_TIME = (1980, 1, 1, 0, 0, 0)
    COUNTY = "bafkreia6tjziby3upxmidymud5iusd32urrztslgrudkwysc7ydmxoekuq"
    SEED = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
    HERE = os.path.dirname(os.path.abspath(__file__))
    HANDLER = os.path.expandvars("$BEXAR_WORK_DIR/gapfill/clerk-handler/handler.mjs")
    BCAD_X = os.path.join(HERE, "..", "..", "scripts", "data_extractor.js")  # the BCAD transform as used for the County build
    DOC_URL = "https://bexar.tx.publicsearch.us/doc/"
    TDHCA_URL = "https://mhweb.tdhca.state.tx.us/mhweb/download_title_count.jsp"
    zin, pages_dir, staged, out = sys.argv[1:5]
    jl = lambda p: [json.loads(l) for l in open(p) if l.strip()]


    def clerk_req(page):
        day, off = re.match(r"(\d{8})-o(\d+)\.json\.gz$", os.path.basename(page)).groups()
        return {"method": "GET", "url": "https://bexar.tx.publicsearch.us/results",
                "multiValueQueryString": {"department": ["RP"], "docTypes": ["DEED"], "limit": ["250"], "offset": [off],
                                          "recordedDateRange": [f"{day},{day}"], "searchType": ["advancedSearch"]}}


    def tdhca_req(date):
        y, m = int(date[:4]), int(date[5:7])
        fr, to = ("01", "06") if m <= 6 else ("07", "12")
        form = dict(status="ACTORCAN", date="sale", frmonth=fr, fryear=str(y), tomonth=to, toyear=str(y), filesize="large",
                    county="BEXAR", section="ALL", wind="ALL", newused="ALL", submit="Submit")
        return {"method": "POST", "url": TDHCA_URL, "headers": {"content-type": "application/x-www-form-urlencoded"},
                "body": urllib.parse.urlencode(form)}


    def iso_mdy(s):  # handler.js isoDate
        m = re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})$", (s or "").strip())
        if not m or (m[3] == "1900" and m[1] == "1" and m[2] == "1"):
            return None
        return f"{m[3]}-{int(m[1]):02d}-{int(m[2]):02d}"


    # ---------- staged rows ----------
    clerk = collections.defaultdict(list)
    for f in ("sales_clerk_legal.jsonl", "sales_clerk_grantee.jsonl"):
        for r in jl(os.path.join(staged, f)):
            clerk[r["request_identifier"]].append(r)
    tdhca = {r["request_identifier"]: r for r in jl(os.path.join(staged, "sales_mh_tdhca.jsonl"))}
    udi = {os.path.basename(p)[5:-5]: json.load(open(p)) for p in glob.glob(os.path.join(staged, "tax_udi", "bcad_*.json"))}

    # ---------- Clerk rows for the staged instruments ----------
    want = {r["instrument_number"] for rs in clerk.values() for r in rs}
    found = {}
    for page in sorted(glob.glob(os.path.join(pages_dir, "**", "*.json.gz"), recursive=True)):
        data = json.load(gzip.open(page))["payload"]["data"]["byHash"]
        for row in data.values():
            n = str(row.get("docNumber") or "")
            if n in want and row.get("docType") == "DEED" and n not in found:
                found[n] = (row, page)
    missing = sorted(want - set(found))
    if missing:
        sys.exit(f"{len(missing)} staged instruments not in the Clerk pages: {missing[:10]}")

    # ---------- classification by handler.js ----------
    ordered = sorted(found)
    grantees = [p["name"] for n in ordered for p in found[n][0].get("parties") or [] if p.get("type") == "grantee" and p.get("name")]
    buyers = [tdhca[k]["buyer"] for k in sorted(tdhca)]
    res = json.loads(subprocess.run(["node", os.path.join(HERE, "gapfill_classify.mjs"), HANDLER], check=True, capture_output=True,
                                    input=json.dumps({"titles": [found[n][0].get("ocrText") for n in ordered], "clerk": grantees,
                                                      "tdhca": buyers}).encode()).stdout)
    title_of = dict(zip(ordered, res["titles"]))
    party_of = dict(zip(grantees, res["clerk"]))
    buyer_of = dict(zip(buyers, res["tdhca"]))


    def person(cls, req, rid):
        return {"birth_date": None, "first_name": cls["first"], "last_name": cls["last"], "middle_name": cls["middle"],
                "prefix_name": None, "suffix_name": cls["suffix"], "us_citizenship_status": None, "veteran_status": None,
                "source_http_request": req, "request_identifier": rid}


    def company(cls, req, rid):
        return {"name": cls["name"], "sunbiz_document_number": None, "source_http_request": req, "request_identifier": rid}


    def udi_tax(rid, d, seed_files):
        """Run the BCAD transform on the staged 2026 detail; keep its tax files."""
        t = tempfile.mkdtemp(prefix="udi-")
        try:
            req = {"method": "GET", "multiValueQueryString": {"PropertyId": [rid], "Year": ["2026"]},
                   "url": "https://hgo.harrisgovern.com/bexar/api/property/property-details/property-detail-data"}
            json.dump({"detail_2026": {"source_http_request": req, "response": d["detail"]}}, open(f"{t}/input.json", "w"))
            for name, o in seed_files.items():
                json.dump(o, open(f"{t}/{name}.json", "w"))
            shutil.copy(BCAD_X, f"{t}/data_extractor.js")
            for m in glob.glob(os.path.join(os.path.dirname(BCAD_X), "*Mapping.js")):
                shutil.copy(m, t)
            p = subprocess.run(["node", "data_extractor.js"], cwd=t, capture_output=True, text=True)
            if p.returncode:
                raise RuntimeError(f"bcad transform {rid}: {p.stderr[-500:]}")
            files = {os.path.basename(f)[:-5]: json.load(open(f)) for f in glob.glob(f"{t}/data/*.json")}
            keep = {k: v for k, v in files.items() if re.match(r"tax_(\d{4}|jurisdiction_\d+|exemption_)", k)}
            rels = {k: v for k, v in files.items() if re.match(r"relationship_(tax_has_tax_jurisdiction|tax_jurisdiction_has_tax_exemption)_\d+$", k)}
            return keep, rels, p.stderr.strip()
        finally:
            shutil.rmtree(t)


    # ---------- merge ----------
    os.makedirs(f"{out}/zips", exist_ok=True)
    rep = collections.Counter()
    reasons = collections.Counter()
    date_diff = []
    changed = sorted(set(clerk) | set(tdhca) | set(udi))
    for rid in changed:
        zp = os.path.join(zin, f"{rid}.zip")
        with zipfile.ZipFile(zp) as z:
            files = {n[5:]: json.loads(z.read(n)) for n in z.namelist() if n.startswith("data/")}
        root = files[COUNTY + ".json"]
        rel = root["relationships"]
        ref = lambda link: link["/"][2:]
        links = lambda v: v if isinstance(v, list) else [v]
        prop = ref(files[ref(links(rel["property_has_address"])[0])]["from"])[:-5]
        assert "property_type" in files[prop + ".json"] and files[prop + ".json"]["parcel_identifier"] == rid, rid

        new = {}
        def add(name, obj):
            assert name not in files and name not in new, name
            new[name] = obj
        def link(key, a, b, name=None):
            name = name or f"gap_relationship_{key}_{sum(1 for k in new if k.startswith(f'gap_relationship_{key}_')) + 1}"
            add(name + ".json", {"from": {"/": f"./{a}.json"}, "to": {"/": f"./{b}.json"}})
            rel[key] = links(rel.get(key, [])) + [{"/": f"./{name}.json"}]

        n = 0
        for r in clerk.get(rid, []):
            row, page = found[r["instrument_number"]]
            req = clerk_req(page); n += 1; sh = f"gap_sales_history_{n}"
            t = title_of[r["instrument_number"]]
            sale = {"ownership_transfer_date": iso_mdy(row.get("instrumentDate")), "source_http_request": req, "request_identifier": rid}
            if sale["ownership_transfer_date"] != r["ownership_transfer_date"]:
                date_diff.append([rid, r["instrument_number"], r["ownership_transfer_date"], sale["ownership_transfer_date"]])
            if t and re.search(r"SUBSTITUTE\s+TRUSTEE", t["text"]):
                sale["sale_type"] = "TrusteeNonJudicialForeclosureSale"
            add(sh + ".json", sale)
            deed = {"source_http_request": req, "instrument_number": str(row["docNumber"])}
            if row.get("bookVolumePage") and row["bookVolumePage"] != "--/--/--":
                for k in ("book", "volume", "page"):
                    if row.get(k):
                        deed[k] = str(row[k])
            if t:
                deed["deed_type"] = t["deedType"]
            deed["request_identifier"] = rid
            add(f"gap_deed_{n}.json", deed)
            link("sales_history_has_deed", sh, f"gap_deed_{n}")
            add(f"gap_file_{n}.json", {"document_type": t["docType"] if t else "ConveyanceDeed", "file_format": None,
                                       "name": f"Bexar County Clerk {row['docType']} {row['docNumber']}",
                                       "original_url": f"{DOC_URL}{row['docId']}", "ipfs_url": None,
                                       "source_http_request": req, "request_identifier": rid})
            link("deed_has_file", f"gap_deed_{n}", f"gap_file_{n}")
            pi = ci = 0
            for party in row.get("parties") or []:
                if party.get("type") != "grantee" or not party.get("name"):
                    continue
                cls = party_of[party["name"]]
                if cls["kind"] == "person":
                    pi += 1; add(f"gap_person_{n}_{pi}.json", person(cls, req, rid)); link("sales_history_has_person", sh, f"gap_person_{n}_{pi}")
                elif cls["kind"] == "company":
                    ci += 1; add(f"gap_company_{n}_{ci}.json", company(cls, req, rid)); link("sales_history_has_company", sh, f"gap_company_{n}_{ci}")
                else:
                    reasons["clerk " + cls.get("reason", cls["kind"])] += 1
            link("property_has_sales_history", prop, sh)
            rep["clerk_sales"] += 1
        if rid in tdhca:
            r = tdhca[rid]; req = tdhca_req(r["ownership_transfer_date"]); n += 1; sh = f"gap_sales_history_{n}"
            add(sh + ".json", {"ownership_transfer_date": r["ownership_transfer_date"], "source_http_request": req, "request_identifier": rid})
            pi = ci = 0
            for cls in buyer_of[r["buyer"]]:
                if cls["kind"] == "person":
                    pi += 1; add(f"gap_person_{n}_{pi}.json", person(cls, req, rid)); link("sales_history_has_person", sh, f"gap_person_{n}_{pi}")
                elif cls["kind"] == "company":
                    ci += 1; add(f"gap_company_{n}_{ci}.json", company(cls, req, rid)); link("sales_history_has_company", sh, f"gap_company_{n}_{ci}")
                else:
                    reasons["tdhca " + cls.get("reason", cls["kind"])] += 1
            rep["tdhca_buyer_mapped" if pi or ci else "tdhca_buyer_unmapped"] += 1
            rep["tdhca_persons"] += pi; rep["tdhca_companies"] += ci
            link("property_has_sales_history", prop, sh)
            rep["tdhca_sales"] += 1
        if rid in udi:
            seed = files[ref(files[SEED + ".json"]["relationships"]["address_has_parcel"])]
            # UDI children were published from the GIS layer (request_identifier BCAD<id>-OID<n>), which the BCAD
            # transform rejects against the detail's PropertyId; its tax entities carry the BCAD request's own id.
            seed_files = {"address": files[ref(seed["from"])], "parcel": {**files[ref(seed["to"])], "request_identifier": rid}}
            keep, rels, warn = udi_tax(rid, udi[rid], seed_files)
            if warn:
                rep[f"udi_warn {rid}: {warn}"] += 1
            for k, v in keep.items():
                add(f"gap_{k}.json", v)
            for k, v in rels.items():
                key = re.match(r"relationship_(.+)_\d+$", k)[1]
                link(key, "gap_" + ref(v["from"])[:-5], "gap_" + ref(v["to"])[:-5])
            for k in sorted(keep):
                if re.match(r"tax_\d{4}$", k):
                    link("property_has_tax", prop, "gap_" + k); rep["udi_tax_years"] += 1
            rep["udi_properties"] += 1

        files.update(new)
        with zipfile.ZipFile(f"{out}/zips/{rid}.zip", "w", zipfile.ZIP_DEFLATED) as z:
            for name in sorted(files):
                z.writestr(zipfile.ZipInfo(f"data/{name}", ZIP_TIME), json.dumps(files[name], indent=2), zipfile.ZIP_DEFLATED)
        rep["properties"] += 1

    report = {"counts": dict(rep), "unmapped_parties": dict(reasons), "clerk_instruments": len(found),
              "date_differs_from_staged": date_diff}
    json.dump(report, open(f"{out}/report.json", "w"), indent=1)
    print(json.dumps({k: v for k, v in report.items() if k != "date_differs_from_staged"} | {"date_diffs": len(date_diff)}, indent=1))


COMMANDS = {
    'legal-keys': legal_keys._main,
    'grantee-index': grantee_index._main,
    'clerk-legal-join': cmd_clerk_legal_join,
    'grantee-match': cmd_grantee_match,
    'mh-match': cmd_mh_match,
    'gapfill-merge': cmd_gapfill_merge,
}
HELP = {
    'legal-keys': 'legal-keys: parse BCAD legals into keys (/tmp/bx/legal_keys.pkl)',
    'grantee-index': 'grantee-index <pages.tgz> <targets.txt> <out.jsonl>',
    'clerk-legal-join': 'clerk-legal-join <pages.tgz> <out.json>',
    'grantee-match': 'grantee-match <targets.txt> <owners.jsonl>[,...] <out.json> [holdout]',
    'mh-match': 'mh-match: #197 no-sale properties vs TDHCA ownership records by HUD label/seal',
}


def _call(name, *args):
    """Run subcommand <name> in this process with <args> as its command line."""
    saved = sys.argv
    sys.argv = [f"{saved[0]} {name}", *map(str, args)]
    try:
        COMMANDS[name]()
    finally:
        sys.argv = saved


def main():
    """Run one subcommand with the arguments the separate script took: <this file> <subcommand> <args...>."""
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip() + "\n\nsubcommands:", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        for n, f in COMMANDS.items():
            d = (HELP.get(n) or f.__doc__ or "").strip().splitlines()
            print(f"  {n:22s} {d[0] if d else ''}", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        sys.exit(0 if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help") else 2)
    name = sys.argv.pop(1)
    sys.argv[0] = f"{sys.argv[0]} {name}"
    COMMANDS[name]()


if __name__ == "__main__":
    main()
