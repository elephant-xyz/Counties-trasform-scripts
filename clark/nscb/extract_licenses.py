"""Extract distinct NSCB contractor license numbers from harvested Clark permit raw.
Search keys only. Writes licenses-input.csv (license, sources, permit_count, sample_names)."""
import gzip, json, glob, re, csv, sys, os, collections, html
BASE = os.path.expanduser('~/oracle-runtime/data/artifacts/permits/clark/full-20261128-permits')
OUT = os.path.expanduser('~/oracle-runtime/data/artifacts/licenses/clark/nscb')
lic = collections.defaultdict(lambda: {'src': collections.Counter(), 'names': collections.Counter()})
stats = collections.Counter()

def norm(tok):
    tok = tok.strip().upper().replace(' ', '')
    m = re.fullmatch(r'0*(\d{1,7})([A-Z]?)', tok)
    if not m or int(m.group(1)) == 0: return None
    return m.group(1).zfill(7) + m.group(2)

def add(l, src, name, permit):
    if not l: return
    lic[l]['src'][src] += 1
    if name: lic[l]['names'][name.strip()[:80]] += 1

def lines(f):
    try:
        with gzip.open(f, 'rt') as fh:
            for line in fh: yield line
    except Exception as e:
        stats['read_error_' + f.split('/')[-4]] += 1

# Las Vegas current (NSCB text) and before-2004 (CONTLICNBR+CONTLICSUB)
for f in glob.glob(BASE + '/las-vegas/raw/list/*.gz'):
    for line in lines(f):
        r = json.loads(line)
        try: b = json.loads(r['bodyText'])
        except Exception: continue
        for ft in b.get('features', []):
            a = ft['attributes']; stats['lv_rows'] += 1
            if 'NSCB' in a:
                s = a.get('NSCB') or ''
                ls = [norm(t) for t in re.findall(r'\b(\d{4,7}[A-Z]?)\s*\|', s + '|')]
                ls = [x for x in ls if x]
                if ls: stats['lv_rows_with_lic'] += 1
                for x in set(ls): add(x, 'las-vegas', a.get('APPLICANT'), a.get('APNO'))
            elif 'CONTLICNBR' in a:
                n = a.get('CONTLICNBR')
                if n:
                    sub = (a.get('CONTLICSUB') or '').strip()
                    x = norm(f'{int(n)}{sub if re.fullmatch("[A-Za-z]", sub) else ""}')
                    if x: stats['lv_rows_with_lic'] += 1; add(x, 'las-vegas-pre2004', a.get('CONT_NAME'), a.get('PERMIT_NUM'))

# Henderson / North Las Vegas Tyler contacts: 'NVSCB: 0079413, 12345'
for j in ('henderson', 'north-las-vegas'):
    for f in glob.glob(BASE + f'/{j}/raw/detail-bt/*.gz') + glob.glob(BASE + f'/{j}/raw/detail/*.gz'):
        for line in lines(f):
            try: r = json.loads(line)
            except Exception: continue
            stats[j + '_details'] += 1; found = set()
            for e in r.get('exchanges', []):
                if e.get('kind') != 'contacts': continue
                try: b = json.loads(e.get('bodyText') or '{}')
                except Exception: continue
                for ct in b.get('Result') or []:
                    s = ' | '.join(str(ct.get(k) or '') for k in ('GlobalEntityName', 'FirstName', 'LastName', 'Title'))
                    for m in re.finditer(r'\bN\.?V\.?S\.?C\.?B\.?\s*(?:LIC(?:ENSE)?)?\s*[#:]?\s*((?:\d{4,7}[A-Za-z]?\s*,?\s*)+)', s, re.I):
                        for t in re.findall(r'\d{4,7}[A-Za-z]?', m.group(1)):
                            x = norm(t)
                            if x: found.add(x); add(x, j, ct.get('GlobalEntityName'), r.get('permit_number'))
            if found: stats[j + '_details_with_lic'] += 1

# Unincorporated Clark Accela detail HTML: 'Nevada Contractor Nevada- 0042684'
for f in glob.glob(BASE + '/clark-unincorporated/raw/addresses/*.gz') + glob.glob(BASE + '/clark-unincorporated/raw/list/*.gz'):
    for line in lines(f):
        try: r = json.loads(line)
        except Exception: continue
        blobs = [r.get('detailHtml') or ''] + [d.get('html', '') if isinstance(d, dict) else str(d) for d in (r.get('detailsHtml') or [])]
        for blob in blobs:
            if not blob: continue
            stats['clark_detail_pages'] += 1; found = False
            for m in re.finditer(r'<td>([^<]*)<br/>\s*([^<]*)<br/>(?:(?!</td>).)*?Nevada-\s*(\d{4,7}[A-Z]?)', blob, re.S):
                x = norm(m.group(3))
                if x: found = True; add(x, 'clark-unincorporated', html.unescape(m.group(2)), None)
            if not found:
                for t in re.findall(r'Nevada-\s*(\d{4,7}[A-Z]?)', blob):
                    x = norm(t)
                    if x: found = True; add(x, 'clark-unincorporated', None, None)
            if found: stats['clark_detail_pages_with_lic'] += 1

with open(OUT + '/licenses-input.csv', 'w', newline='') as fh:
    w = csv.writer(fh); w.writerow(['license_number', 'sources', 'permit_mentions', 'sample_names'])
    for l in sorted(lic):
        d = lic[l]
        w.writerow([l, ';'.join(f'{k}:{v}' for k, v in sorted(d['src'].items())), sum(d['src'].values()),
                    ' || '.join(n for n, _ in d['names'].most_common(3))])
per = collections.Counter()
for l, d in lic.items():
    for k in d['src']: per[k] += 1
summary = {'distinct_licenses': len(lic), 'per_source_distinct': per, 'stats': stats}
json.dump(summary, open(OUT + '/licenses-input.summary.json', 'w'), indent=1, default=dict)
print(json.dumps(summary, indent=1, default=dict))
