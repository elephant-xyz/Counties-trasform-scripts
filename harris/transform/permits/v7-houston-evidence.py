#!/usr/bin/env python3
"""v7 link check: the permit's own address text for Houston candidate rows, read from the replayed published requests
(checks/houston-nozip/raw). Output: data/runs/harris/permits-v7/houston-evidence.tsv (acct, id, address, zip, how).
usage: python3 v7-houston-evidence.py <candidates.ndjson> <raw-dir> <out.tsv>"""
import sys, json, re, html, zipfile, os, urllib.parse, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from houston_soldpermits_parse import parse as sold_parse
cand, raw, out = sys.argv[1:4]
files = {}
for l in open(os.path.join(raw, 'receipts.ndjson')):
    r = json.loads(l); files[r['url']] = os.path.join(raw, r['file'])
def full_url(c):
    u = c['url']; q = [(k, x) for k, v in (c.get('q') or {}).items() for x in v]
    return u + ('?' + urllib.parse.urlencode(q) if q else '')
def norm_url(u):  # the replayer built the URL with URLSearchParams; compare on parsed parts
    p = urllib.parse.urlsplit(u); return (p.scheme, p.netloc, p.path, tuple(sorted(urllib.parse.parse_qsl(p.query, keep_blank_values=True))))
files = {norm_url(u): f for u, f in files.items()}
def docx_rows(p):
    x = zipfile.ZipFile(p).read('word/document.xml').decode('utf8')
    for r in re.findall(r'<w:tr[ >].*?</w:tr>', x, re.S):
        yield [html.unescape(''.join(re.findall(r'<w:t(?: [^>]*)?>([^<]*)</w:t>', c))).replace('\xa0', ' ').strip() for c in re.findall(r'<w:tc>.*?</w:tc>', r, re.S)]
def xlsx_rows(p):
    z = zipfile.ZipFile(p); ss = []
    if 'xl/sharedStrings.xml' in z.namelist():
        ss = [html.unescape(re.sub('<[^>]+>', '', s)) for s in re.findall(r'<si>(.*?)</si>', z.read('xl/sharedStrings.xml').decode(), re.S)]
    sheet = sorted(n for n in z.namelist() if n.startswith('xl/worksheets/sheet'))[0]
    for r in re.findall(r'<row[^>]*>(.*?)</row>', z.read(sheet).decode(), re.S):
        row = {}
        for c in re.finditer(r'<c r="([A-Z]+)\d+"([^>]*?)(?:/>|>(.*?)</c>)', r, re.S):
            col, a, b = c.group(1), c.group(2), c.group(3) or ''
            v = re.search(r'<v>(.*?)</v>', b, re.S); v = v.group(1) if v else ''
            if 't="s"' in a and v != '': v = ss[int(v)]
            elif 't="inlineStr"' in a: v = re.sub('<[^>]+>', '', b)
            row[col] = html.unescape(v)
        if row:
            n = max(ord(k[-1]) - 64 for k in row if len(k) == 1)
            yield [row.get(chr(65 + i), '') for i in range(n)]
def html_rows(p):
    t = open(p, encoding='latin-1').read()
    for r in re.findall(r'<tr.*?</tr>', t, re.S | re.I):
        yield [re.sub(r'\s+', ' ', html.unescape(re.sub('<[^>]+>', '', c))).strip() for c in re.findall(r'<t[dh].*?</t[dh]>', r, re.S | re.I)]
cache = {}
def table(f):
    """eReport file -> {project_no: [(zip, address)]}"""
    if f in cache: return cache[f]
    head = open(f, 'rb').read(4); d = collections.defaultdict(list)
    try:
        if head[:2] == b'PK':
            names = zipfile.ZipFile(f).namelist(); rows = docx_rows(f) if 'word/document.xml' in names else xlsx_rows(f)
        elif head[:1] == b'<': rows = html_rows(f)
        else: rows = []
        for r in rows:
            c = [str(x).strip() for x in r]
            if len(c) >= 5 and re.fullmatch(r'\d{5}(-\d{4})?', c[0] or ''): d[c[3].strip()].append((c[0][:5], c[4]))
    except Exception as e: d['__error__'] = [str(e)]
    cache[f] = d; return d
def arcgis(f):
    if f in cache: return cache[f]
    j = json.load(open(f)); d = {}
    for ft in j.get('features', []):
        a = ft['attributes']; oid = a.get('OBJECTID_1', a.get('OBJECTID')); d[str(oid)] = a
    cache[f] = d; return d
def sold(f):
    if f in cache: return cache[f]
    rows, st = sold_parse(open(f, encoding='latin1').read()); d = collections.defaultdict(list)
    for r in rows or []: d[(r['project_no'] or '').strip()].append(r['address'])
    cache[f] = d; return d
n = collections.Counter()
with open(out, 'w') as fo:
    fo.write('acct\tid\tsource\taddress\tzip\thow\n')
    for l in open(cand):
        c = json.loads(l); f = files.get(norm_url(full_url(c))); addr = z = None; how = 'request_not_replayed'
        if f:
            how = 'not_found_in_reply'
            if 'arcgis.com' in c['url']:
                a = arcgis(f).get(c['id'].rsplit(':', 1)[1])
                if a:
                    addr = next((a[k] for k in ('ADDRESS', 'Address', 'address', 'USER_Address', 'Match_addr', 'SITE_ADDR', 'Location') if a.get(k)), None)
                    z = next((str(a[k])[:5] for k in ('ZIP', 'Zip', 'ZIPCODE', 'ZIP_CODE', 'USER_Zip') if a.get(k)), None); how = 'arcgis' if addr else 'no_address_field:' + ','.join(a.keys())[:120]
            elif 'WFServlet' in c['url']:
                v = sold(f).get(c['id'].split(':')[1])
                if v and len(set(v)) == 1: addr, z, how = v[0], c['q']['SRH'][0], 'sold_report'
                elif v: how = 'several_addresses_for_the_project'
            else:
                v = table(f).get(c['id'].split(':')[1]) or table(f).get(c.get('permit_number') or '')
                if v and len(set(v)) == 1: z, addr = v[0]; how = 'ereport'
                elif v: how = 'several_addresses_for_the_project'
        n[(c['source'], how.split(':')[0])] += 1
        fo.write('\t'.join([c['acct'], c['id'], c['source'], re.sub(r'\s+', ' ', addr or ''), z or '', how]) + '\n')
for k, v in sorted(n.items()): print(v, k)
