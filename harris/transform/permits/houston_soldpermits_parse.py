#!/usr/bin/env python3
"""Parse a City of Houston 'Online Sold Permit Search' WebFOCUS active report (cohtora.houstontx.gov
online_per_se.fex, AHTML) into rows: project_no, permit_desc, owner_occupant, address, project_desc, valuation, permit_type.
The report embeds a string pool (ARstrings=[...]) and row cells (T_cont[NumOfTable]=[[[i,i,t],...7 cells, ...]])."""
import re, sys, json
COLS = ['project_no', 'permit_desc', 'owner_occupant', 'address', 'project_desc', 'valuation', 'permit_type']
TOK = re.compile(r"'((?:[^'\\]|\\.)*)'|\"((?:[^\"\\]|\\.)*)\"|(-?\d+(?:\.\d+)?)|(,)|(\])", re.S)
def unq(s): return re.sub(r"\\(.)", lambda m: {'n': '\n', 't': '\t', 'r': '\r'}.get(m.group(1), m.group(1)), s)
def parse(html):
    m = re.search(r"\nARstrings=\[", html)
    if not m: return None, 'no-ARstrings'
    pool, pos = [], m.end()
    while True:
        t = TOK.match(html, pos) or TOK.match(html, pos + len(html[pos:]) - len(html[pos:].lstrip()))
        ws = len(html[pos:]) - len(html[pos:].lstrip()); pos += ws; t = TOK.match(html, pos)
        if t.group(5): break
        if t.group(4): pos = t.end(); continue
        if t.group(1) is not None: pool.append(unq(t.group(1)))
        elif t.group(2) is not None: pool.append(unq(t.group(2)))
        else: pool.append(t.group(3))
        pos = t.end()
    m2 = re.search(r"T_cont\[NumOfTable\]=\s*\[", html[pos:])
    if not m2: return [], 'no-T_cont'
    s = pos + m2.end() - 1; e = html.find(';', s)
    arr = json.loads(html[s:e])
    rows = []
    for r in arr:
        cells = r[:7]; row = {}
        for k, c in zip(COLS, cells):
            row[k] = pool[c[0]].strip() if isinstance(c, list) and c[0] < len(pool) else None
        rows.append(row)
    return rows, 'ok'
if __name__ == '__main__':
    import gzip
    for f in sys.argv[1:]:
        op = gzip.open if f.endswith('.gz') else open
        html = op(f, 'rt', encoding='latin1').read()
        rows, st = parse(html); n = re.findall(r'NUMBER OF RECORDS IN TABLE=\s*(\d+)', html)
        print(f, st, len(rows or []), n, file=sys.stderr)
        for r in rows or []: print(json.dumps(r))
