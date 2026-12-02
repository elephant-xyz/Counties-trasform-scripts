"""Inputs of transforms/harris-tx-permits-v5/transform.mjs, built from the v5 research (no network):
  build/relink-high.tsv.gz    work/relink-links.tsv.gz cut to the HIGH-CONFIDENCE tiers
                              (jurisdiction, id, acct, rule, tier). Tiers: roll (unit / edit1 / road), point_same
                              (address-point rule, account's house number = the permit's), point_nonum (account has no
                              house number). Dropped: point_differ (account's house number differs), low (juris / one_improved).
  build/additions.ndjson.gz   rows of the new sources already joined BY ADDRESS with the research's own join
                              (repair/harris-tx-permits-v4/scripts/houston_addr.py Index.join; the same call the count
                              scripts made): culvert, ereport-live, sold-mh, bunker-hill, spring-valley.
  build/sold-manifest-v5.ndjson         sold-permit manifest lines of the COMPLETE months only (frozen copy)
  build/sold-manifest-v4-build.ndjson   the manifest the v4 full build read (copy of its snapshot)
  build/inputs-stats.json
Owner / occupant / contractor / "issued to" text is never read into the outputs.
Usage: python3 -I build-v5-inputs.py <last complete sold month yyyymm>"""
import sys, os, re, csv, gzip, json, glob, subprocess, collections, shutil
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import v5lib
from v5lib import parse_addr
V5, R = v5lib.V5, v5lib.R
LAST = sys.argv[1]
B = f'{V5}/build'; os.makedirs(B, exist_ok=True)
S = {}
URLRX = re.compile(r'^https?://[a-zA-Z0-9.-]+(:[0-9]+)?(/[#a-zA-Z0-9._%-]+)*$')

# ---- 1. relink tiers
num = {}
with open(v5lib.ROLL, encoding='utf8') as f:
    next(f)
    for l in f:
        a = l.split('\t'); num[a[0]] = a[4].lstrip('0')
t = collections.Counter(); acc = collections.defaultdict(set)
with gzip.open(f'{B}/relink-high.tsv.gz', 'wt') as o:
    for l in gzip.open(f'{V5}/work/relink-links.tsv.gz', 'rt'):
        j, i, addr, acct, how = l.rstrip('\n').split('\t')
        if how in ('unit', 'edit1', 'road'): tier = 'roll'
        elif how in ('juris', 'one_improved'): tier = 'low'
        else:
            p = parse_addr(addr); an = num.get(acct, '')
            tier = 'point_same' if p and an == p[0] else 'point_nonum' if an == '' else 'point_differ'
        t[f'{how}|{tier}'] += 1; acc[tier].add(acct)
        if tier in ('roll', 'point_same', 'point_nonum'): o.write('\t'.join((j, i, acct, how, tier)) + '\n')
S['relink'] = {'links_by_rule_and_tier': dict(sorted(t.items())), 'accounts_by_tier': {k: len(v) for k, v in acc.items()}}

# ---- sold-permit manifests
live = f'{R}/repair/harris-tx-permits-v4/source/houston-soldpermits/manifest.ndjson'
snap = f'{R}/repair/harris-tx-permits-v4/convert-full-cli2/v4-snapshot/source/houston-soldpermits/manifest.ndjson'
shutil.copyfile(snap, f'{B}/sold-manifest-v4-build.ndjson')
zips = [z for z in open(f'{R}/repair/harris-tx-permits-v4/source/houston-soldpermits/zips.txt').read().split() if re.fullmatch(r'\d{5}', z)]
lines = [l for l in open(live) if l.strip()]
man = [json.loads(l) for l in lines]
bym = collections.defaultdict(list)
for m in man: bym[m['from'][:6]].append(m)
keep = [l for l, m in zip(lines, man) if m['from'][:6] <= LAST]
open(f'{B}/sold-manifest-v5.ndjson', 'w').write(''.join(keep))
S['sold_months'] = {ym: {'queries': len(v), 'ok': sum(1 for m in v if m['ok']), 'with_rows': sum(1 for m in v if m['ok'] and m['records']), 'included': ym <= LAST} for ym, v in sorted(bym.items())}
S['sold_zips_queried_per_month'] = len(zips)
v4m = {(m['zip'], m['from'][:6]) for m in map(json.loads, open(snap)) if m['ok'] and m['records']}
v5m = {(m['zip'], m['from'][:6]) for m in map(json.loads, keep) if m['ok'] and m['records']}
assert v4m <= v5m
S['sold_months_added_after_v4_build'] = sorted({ym for _, ym in v5m - v4m})

idx = v5lib.index(); out = gzip.open(f'{B}/additions.ndjson.gz', 'wt')
def emit(src, acct, rule, **kw): out.write(json.dumps({'src': src, 'acct': acct, 'rule': rule, **kw}) + '\n')
def txt(p): return subprocess.run(['pdftotext', '-layout', p, '-'], capture_output=True).stdout.decode('utf8', 'replace')

# ---- 2. Harris County Engineer Culvert_Permit_History: rows not held, joined by ADDRESS only
held = set(); heldid = set()
with gzip.open(f'{R}/repair/harris-tx-permits-v3/source/harris-county/rows.ndjson.gz', 'rt') as f:
    for l in f:
        a = json.loads(l)['attributes']; held.add(a.get('PERMITNUMBER')); heldid.add(a.get('ID'))
sp = {}
for l in gzip.open(f'{V5}/work/spatial-culvert.ndjson.gz', 'rt'):
    r = json.loads(l); sp[r['oid']] = r.get('acct')
t = collections.Counter(); accts = set()
with gzip.open(f'{V5}/source/hc-culvert-permits/rows.ndjson.gz', 'rt') as f:
    for l in f:
        row = json.loads(l); a = row['attributes']; t['rows'] += 1
        if a['PERMITNUMBER'] in held: t['held_by_permit_number'] += 1; continue
        if a['ID'] in heldid: t['held_by_id'] += 1; continue
        t['not_held'] += 1
        addr = re.sub(r'\sTX\s+(\d{5})\s*$', r' \1', a['FULLADDRESS'] or '')
        acct, m = idx.join(addr)
        if not acct:
            t['excluded_point_only_join' if sp.get(a['OBJECTID']) else 'unjoined_' + m] += 1; continue
        t['join_' + m] += 1; accts.add(acct)
        emit('culvert', acct, m, oid=a['OBJECTID'], number=a['PERMITNUMBER'], permitname=a.get('PERMITNAME'), apptype=a.get('APPTYPE'), status=a.get('STATUS'), projectstatus=a.get('PROJECTSTATUS'),
             issued_ms=a.get('ISSUEDDATE'), submitted_ms=a.get('PROJECTSUBMITDATE'), request_url=row['request_url'])
S['culvert'] = {**t, 'joined_accounts': len(accts)}

# ---- 3. Houston eReport files from the live archive page (work/ereport-live.csv, written by scripts/ereport-live.py)
urls = {}
for rp in glob.glob(f'{V5}/source/houston-ereport-live/*.receipt.json'):
    j = json.load(open(rp)); fn = os.path.basename(rp)[:-len('.receipt.json')]
    if j['http_status'] == 200: urls[fn] = j['url'].replace(' ', '%20')
heldk = set()
for f in [f'{R}/repair/harris-tx-permits-v3/source/houston-wayback/houston-wayback.csv'] + glob.glob(f'{R}/repair/harris-tx-permits-v2/source/houston/*.csv'):
    for r in csv.DictReader(open(f, encoding='utf8', errors='replace')):
        heldk.add((r.get('project_no', '').strip(), r.get('permit_date', '')[:10], r.get('permit_type', '').strip()))
t = collections.Counter(); accts = set(); seen = set(); badurl = set()
for r in csv.DictReader(open(f'{V5}/work/ereport-live.csv', encoding='utf8')):
    t['rows'] += 1
    k = (r['project_no'].strip(), r['permit_date'][:10], r['permit_type'].strip())
    if k in heldk: t['held'] += 1; continue
    if k in seen: t['duplicate'] += 1; continue
    seen.add(k)
    u = urls.get(r['source_file'])
    if not u or not URLRX.match(u): badurl.add(r['source_file']); t['no_valid_request_url'] += 1; continue
    acct, m = idx.join(r['address'], r['zip_code'])
    if not acct: t['unjoined_' + m] += 1; continue
    t['join_' + m] += 1; accts.add(acct)
    emit('ereport-live', acct, m, project_no=r['project_no'].strip(), permit_date=r['permit_date'][:10], permit_type=r['permit_type'], comments=r['comments'], url=u)
S['ereport-live'] = {**t, 'joined_accounts': len(accts), 'files_with_receipt': len(urls), 'files_without_valid_url': sorted(badurl)}

# ---- 4. sold-permit type MH (mobile home), complete months only
t = collections.Counter(); accts = set(); seen = set()
for z, ym in sorted(v5m, key=lambda x: (x[1], x[0])):
    f = f'{R}/repair/harris-tx-permits-v4/source/houston-soldpermits/raw/{z}/{ym}.csv'
    if not os.path.exists(f): t['file_missing'] += 1; continue
    for r in csv.reader(open(f, encoding='latin1')):
        if len(r) < 7 or r[6].strip() != 'MH': continue
        pn, addr, pdesc = r[0].strip(), r[3].strip(), r[4].strip()   # r[2] owner / occupant: never read
        t['rows'] += 1
        if (pn, addr) in seen: t['duplicate'] += 1; continue
        seen.add((pn, addr))
        if re.search('VOID', pdesc, re.I): t['void'] += 1; continue
        acct, m = idx.join(addr, z)
        if not acct: t['unjoined_' + m] += 1; continue
        t['join_' + m] += 1; accts.add(acct)
        emit('sold-mh', acct, m, pn=pn, zipq=z, ym=ym, v4_month=(z, ym) in v4m)
S['sold-mh'] = {**t, 'joined_accounts': len(accts)}

# ---- 5. Bunker Hill Village "Project Master Report" PDFs (Internet Archive copies). Latest capture of a project wins.
BH_DROP = {'TREE', 'VACPROP', 'ALARM', 'SIGN', 'GARAGESALE', 'CODE', 'SOLICITOR', 'TELECOM',  # research list
           'PE', 'ADMIN', 'MOVING', 'PLB-AGT'}  # public event, administration, street blocking, annual gas test: not work on a property
def mdy(v):
    m = re.fullmatch(r'(\d{1,2})/(\d{1,2})/(\d{4})', v or '')
    return f'{m.group(3)}-{int(m.group(1)):02d}-{int(m.group(2)):02d}' if m and m.group(3) >= '1990' and 1 <= int(m.group(1)) <= 12 and 1 <= int(m.group(2)) <= 31 else None
t = collections.Counter(); proj = {}; notpdf = []
for p in sorted(glob.glob(f'{V5}/source/bunker-hill-wayback/*.pdf')):
    if open(p, 'rb').read(5) != b'%PDF-': notpdf.append(os.path.basename(p)); continue
    rc = json.load(open(p + '.receipt.json')); u = re.sub(r'(id_/)https?://', r'\1', rc['url'])
    assert URLRX.match(u), u
    for blk in re.split(r'\n(?=PROJECT:)', txt(p)):
        m = re.match(r'PROJECT:\s*(\S+)\s+-\s+(.*?)\s+TYPE:\s*(\S+)\s+(.*?)\s*\n\s*PROPERTY:\s*(.*?)\s*\n\s*APPLIED DATE:\s*(\S+)\s+ISSUED DATE:\s*(\S+)\s+EXPIRATION DATE:\s*(\S+)\s+COMPLETION DATE:\s*(\S+)', blk)
        if not m: continue
        st = re.search(r'\n\s*STATUS:\s*(.*?)\s+BALANCE:', blk)
        proj[m.group(1)] = {'number': m.group(1), 'tcode': m.group(3), 'tdesc': m.group(4), 'addr': m.group(5), 'applied': mdy(m.group(6)), 'issued': mdy(m.group(7)), 'completed': mdy(m.group(9)), 'status': st.group(1) if st else None, 'url': u}
accts = set(); types = collections.Counter()
for pr in proj.values():
    t['projects'] += 1; types[pr['tcode']] += 1
    if pr['tcode'] in BH_DROP: t['dropped_type_' + ('research_list' if pr['tcode'] in ('TREE', 'VACPROP', 'ALARM', 'SIGN', 'GARAGESALE', 'CODE', 'SOLICITOR', 'TELECOM') else 'not_property_work')] += 1; continue
    if re.search('ABANDON|VOID|CANCEL', pr['status'] or '', re.I): t['dropped_status'] += 1; continue
    acct, m = idx.join(pr.pop('addr'), '77024')
    if not acct: t['unjoined_' + m] += 1; continue
    t['join_' + m] += 1; accts.add(acct); emit('bunker-hill', acct, m, **pr)
S['bunker-hill'] = {**t, 'joined_accounts': len(accts), 'captures_not_pdf': notpdf, 'types': dict(types.most_common())}

# ---- 6. Spring Valley Village monthly "Permits Issued by Type" PDFs, June 2022 - Dec 2024
FRAG = re.compile(r'^\s{0,8}([A-Z]{2,6}-(?:\d{4}-(?:\d{3,5})?)?|\d{4}-(?:\d{3,5})?|\d{3,5})(?=\s|$)')
DATEROW = re.compile(r'(\d{1,2}/\d{1,2}/\d{4})\s+(\d+\s+[A-Za-z0-9][A-Za-z0-9 .\'/-]*?)(?:\s{2,}|$)')
SV_DROP = {'SIGN', 'TREE', 'RVV', 'PODS', 'TEST'}
t = collections.Counter(); accts = set(); seen = set(); rows = []
for p in sorted(glob.glob(f'{V5}/source/spring-valley/reports/*.pdf')):
    rc = json.load(open(p + '.receipt.json')); assert rc['http_status'] == 200 and URLRX.match(rc['url']), rc['url']
    L = txt(p).split('\n'); cat = None; isrow = [bool(DATEROW.search(l)) for l in L]
    for i, l in enumerate(L):
        if l[:1].strip() and re.match(r'^[A-Z][A-Za-z/&,() -]+$', l.rstrip()) and not l.startswith('Permit'): cat = l.strip()
        m = DATEROW.search(l)
        if not m: continue
        # permit id: fragments in the first column (never the owner column) on this line, up to 3 lines above (prefix / year)
        # and up to 3 below (sequence), not crossing another permit row
        pre = seq = None; f0 = FRAG.match(l); f0 = f0.group(1) if f0 else ''
        up = [f0] if f0 else []
        for k in range(i - 1, max(i - 4, -1), -1):
            if isrow[k]: break
            f = FRAG.match(L[k])
            if f: up.insert(0, f.group(1))
            if up and re.match(r'^[A-Z]', up[0]): break
        dn = []
        for k in range(i + 1, min(i + 4, len(L))):
            if isrow[k]: break
            f = FRAG.match(L[k])
            if f and re.fullmatch(r'\d{3,5}', f.group(1)): dn.append(f.group(1)); break
        pid = ''.join(up + dn); pid = pid if re.fullmatch(r'[A-Z]{2,6}-\d{4}-\d{3,5}', pid) else None
        addr = m.group(2).strip(); nx = L[i + 1] if i + 1 < len(L) else ''
        w = re.search(r'^\s{20,}([A-Za-z]{2,4})\s{2,}', nx)
        if w and w.group(1).upper() in ('LN', 'DR', 'ST', 'RD', 'CT', 'CIR', 'BLVD', 'FWY', 'WAY', 'PL', 'TRL'): addr += ' ' + w.group(1)
        rows.append({'month': os.path.basename(p)[:7], 'number': pid, 'category': cat, 'issued': mdy(m.group(1)), 'addr': addr, 'url': rc['url']})
pc = collections.defaultdict(collections.Counter)
for r in rows:
    if r['number'] and r['category']: pc[r['number'].split('-')[0]][r['category']] += 1
cats = collections.Counter()
for r in rows:
    t['rows'] += 1
    key = r['number'] or f"{r['month']}|{r['issued']}|{r['addr']}"
    if key in seen: t['duplicate'] += 1; continue
    seen.add(key)
    if r['number']:
        pfx = r['number'].split('-')[0]; r['prefix'] = pfx
        if pc[pfx]: r['category'] = pc[pfx].most_common(1)[0][0]
    else: t['permit_number_not_parsed'] += 1
    cats[r['category']] += 1
    if r.get('prefix') in SV_DROP or re.search(r'SIGN|TREE REMOVAL|RV VISITOR|PODS|TEST PERMIT', (r['category'] or '').upper()): t['dropped_not_property_work'] += 1; continue
    acct = m = None
    for z in ('77055', '77024'):
        acct, m = idx.join(r['addr'], z)
        if acct or m == 'addr_ambiguous': break
    if not acct: t['unjoined_' + m] += 1; continue
    t['join_' + m] += 1; accts.add(acct); a = r.pop('addr'); emit('spring-valley', acct, m, key=key, **r)
S['spring-valley'] = {**t, 'joined_accounts': len(accts), 'categories': dict(cats.most_common()), 'prefix_category': {k: v.most_common(1)[0][0] for k, v in pc.items()}}
out.close()
json.dump(S, open(f'{B}/inputs-stats.json', 'w'), indent=1); print(json.dumps(S, indent=1))
