"""Spring Valley Village monthly 'Permits Issued by Type' PDFs (live site), Bunker Hill Village 'Project Master Report'
PDFs (Internet Archive copies) and the TDLR TABS pilot (60 project pages): parse, join by address, count new accounts."""
import sys, os, re, glob, json, subprocess, collections, html
sys.path.insert(0, os.path.dirname(__file__)); import v5lib
idx = v5lib.index(); have = v5lib.have(); res = {}
def txt(p): return subprocess.run(['pdftotext', '-layout', p, '-'], capture_output=True).stdout.decode('utf8', 'replace')
def measure(name, rows, zips):
    """rows: (id, address); zips: candidate ZIPs tried in order when the address has none"""
    t = collections.Counter(); accts = set(); seen = set()
    for rid, addr in rows:
        if rid in seen: continue
        seen.add(rid); a = None; m = None
        for z in zips:
            a, m = idx.join(addr, z)
            if a or m == 'addr_ambiguous': break
        t[m] += 1
        if a: accts.add(a)
    new = accts - have
    open(f'{v5lib.V5}/work/new-{name}.txt', 'w').write('\n'.join(sorted(new)) + '\n')
    res[name] = {'rows': len(seen), 'join': dict(t), 'joined_permits': sum(v for k, v in t.items() if k in ('addr', 'addr_core', 'addr_unit')), 'joined_accounts': len(accts), 'new_accounts': len(new), 'points': round(100 * len(new) / v5lib.DENOM, 4)}
# Spring Valley: permit id like 'CADD-2024-' + next-line '0005'; date + address on the row
rows = []; skip = collections.Counter()
for p in sorted(glob.glob(f'{v5lib.V5}/source/spring-valley/reports/*.pdf')):
    L = txt(p).split('\n'); cat = None
    for i, l in enumerate(L):
        m = re.search(r'(\d{1,2}/\d{1,2}/\d{4})\s+(\d+\s+[A-Za-z0-9][A-Za-z0-9 .\'/-]*?)(?:\s{2,}|$)', l)
        if not m: continue
        pid = re.match(r'\s*([A-Z]{2,6}-\d{4}-)', l) or re.match(r'\s*([A-Z]{2,6}-\d{4}-)', L[i - 1] if i else '') or re.match(r'\s*([A-Z]{2,6}-\d{4}-)', L[i + 1] if i + 1 < len(L) else '')
        addr = m.group(2).strip()
        # the address may wrap to the next line (street suffix alone)
        nx = L[i + 1] if i + 1 < len(L) else ''
        w = re.search(r'^\s{20,}([A-Za-z]{2,4})\s{2,}', nx)
        if w and w.group(1).upper() in ('LN', 'DR', 'ST', 'RD', 'CT', 'CIR', 'BLVD', 'FWY', 'WAY', 'PL', 'TRL'): addr += ' ' + w.group(1)
        rows.append((f'{os.path.basename(p)[:7]}|{(pid.group(1) if pid else "?")}|{m.group(1)}|{addr}', addr))
measure('spring-valley', rows, ['77055', '77024'])
# Bunker Hill: PROJECT: n - desc ... PROPERTY: address
rows = []; types = collections.Counter()
for p in sorted(glob.glob(f'{v5lib.V5}/source/bunker-hill-wayback/*.pdf')):
    t = txt(p)
    for m in re.finditer(r'PROJECT:\s*(\S+)\s+-\s+(.*?)\s+TYPE:\s*(\S+).*?\n\s*PROPERTY:\s*(.*?)\s*\n', t):
        types[m.group(3)] += 1
        if m.group(3) in ('TREE', 'VACPROP', 'ALARM', 'SIGN', 'GARAGESALE', 'CODE', 'SOLICITOR', 'TELECOM'): continue
        rows.append((m.group(1), m.group(4)))
res['bunker-hill-types'] = types.most_common(25)
measure('bunker-hill', rows, ['77024'])
# TABS pilot
rows = []
for p in sorted(glob.glob(f'{v5lib.V5}/source/tdlr-tabs/pilot/*.html')):
    t = open(p, encoding='utf8', errors='replace').read(); t = html.unescape(re.sub(r'<[^>]+>', '|', re.sub(r'<script.*?</script>|<style.*?</style>', '', t, flags=re.S))); t = re.sub(r'[|\s]*\|[|\s]*', ' | ', t)
    m = re.search(r'Location Address: \| (.*?) \| (.*?), TX (\d{5})', t)
    if m: rows.append((os.path.basename(p), f'{m.group(1)} {m.group(3)}'))
    else: rows.append((os.path.basename(p), ''))
measure('tabs-pilot', rows, [None])
print(json.dumps(res, indent=1))
