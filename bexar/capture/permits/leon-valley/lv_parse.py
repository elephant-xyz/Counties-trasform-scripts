"""Parse Leon Valley 'PERMIT TOTALS' PDFs into rows (one per project number).
usage: python3 -I lv_parse.py <pdf_root> <out.csv>
Columns are found from header words; each word goes to the nearest header centre,
and to the project row whose anchor (project number) is nearest vertically.
"""
import csv, os, re, sys
import pdfplumber

ID = re.compile(r'^(PZ-)?\d{4}-\d+$')
HEADS = ['Project', 'Type', 'Business', 'Address', 'Status', 'Created', 'Issued', 'Fees']
DATE = re.compile(r'\d{1,2}/\d{1,2}/\d{2,4}')


def headers(words):
    # header row = the line holding 'Address'; take column words within 12pt of it
    addr = [w for w in words if w['text'] == 'Address']
    if not addr:
        return None
    a = addr[0]
    near = sorted([w for w in words if abs(w['top'] - a['top']) < 12], key=lambda w: w['x0'])
    hs = {}
    for w in near:
        t = w['text']
        if t == 'Project' and 'Project' in hs:
            continue
        if t in ('Applicant', 'Email', 'Phone'):
            t = 'Contact%d' % len([k for k in hs if k.startswith('Contact')])
        elif t not in HEADS:
            continue
        hs.setdefault(t, w)
    if 'Status' in hs and 'Project' in hs:
        return {k: ((v['x0'] + v['x1']) / 2, max(x['bottom'] for x in near)) for k, v in hs.items()}
    return None


def parse(path):
    rows = []
    hdr = None
    with pdfplumber.open(path) as pdf:
        for page in pdf.pages:
            words = page.extract_words(keep_blank_chars=False, use_text_flow=False)
            h = headers(words)
            if h:
                hdr = h
            if not hdr:
                continue
            top = h['Address'][1] if h else 0
            cols = {k: v[0] for k, v in hdr.items() if k != 'Type'}
            if 'Type' in hdr:
                cols['Type'] = hdr['Type'][0]
            gen = [w['bottom'] for w in words if w['text'] in ('Generated', 'TOTALS')]
            top = max([top] + gen)
            body = [w for w in words if w['top'] > top + 1 and not w['text'].startswith('Page')]
            pid_x = cols['Project']
            anchors = sorted([w for w in body if ID.match(w['text']) and abs((w['x0'] + w['x1']) / 2 - pid_x) < 40],
                             key=lambda w: w['top'])
            if not anchors:
                continue
            ys = [(a['top'] + a['bottom']) / 2 for a in anchors]
            recs = [{'project': a['text'], 'parts': {}} for a in anchors]
            for w in body:
                if w in anchors:
                    continue
                cy = (w['top'] + w['bottom']) / 2
                if cy < ys[0] - 30 or cy > ys[-1] + 30:
                    continue
                i = min(range(len(ys)), key=lambda j: abs(ys[j] - cy))
                cx = (w['x0'] + w['x1']) / 2
                c = min(cols, key=lambda k: abs(cols[k] - cx))
                recs[i]['parts'].setdefault(c, []).append((w['top'], w['x0'], w['text']))
            for r in recs:
                def g(k):
                    return ' '.join(t for _, _, t in sorted(r['parts'].get(k, [])))
                typ, addr = g('Type') or g('Project'), g('Address')
                # a centred address can spill its house number into the type column
                hn = [t for t in typ.split() if re.fullmatch(r'\d{3,5}', t)]
                if not hn and not re.match(r'\d', addr):
                    # or into a contact/business column (phones print as "(210)" + "568-9999")
                    for k in r['parts']:
                        if k not in ('Address', 'Type', 'Project'):
                            hn += [t for _, _, t in sorted(r['parts'][k]) if re.fullmatch(r'\d{3,5}', t)]
                if hn and not re.match(r'\d', addr):
                    addr = hn[0] + ' ' + addr
                    typ = ' '.join(t for t in typ.split() if t != hn[0])
                rows.append({'project': r['project'], 'type': typ, 'business': g('Business'),
                             'address': addr, 'status': g('Status'),
                             'created': (DATE.findall(g('Created')) or [''])[0],
                             'issued': (DATE.findall(g('Issued')) or [''])[0]})
    return rows


root, out = sys.argv[1], sys.argv[2]
with open(out, 'w', newline='') as f:
    wr = csv.DictWriter(f, ['file', 'project', 'type', 'business', 'address', 'status', 'created', 'issued'])
    wr.writeheader()
    for d, _, fs in os.walk(root):
        for n in sorted(fs):
            if n.endswith('.pdf'):
                p = os.path.join(d, n)
                for r in parse(p):
                    wr.writerow({'file': os.path.relpath(p, root), **r})
