import os
import csv, json, re, collections as C
from pathlib import Path
ROOT = Path(os.environ['WAKE_WORK_DIR']) / '.'; TB = ROOT/'track-b'; TD = ROOT/'track-d'; G9 = ROOT/'track-e/gap-v9'
_src = (TD/'scripts/addrkey.py').read_text().split('\ninp, col, outp')[0]; _ns = {}; exec(compile(_src, 'addrkey.py', 'exec'), _ns); addr_key = _ns['key']
TOWNS = ['FUQUAY VARINA','FUQUAY-VARINA','HOLLY SPRINGS','NEW HILL','WAKE FOREST','APEX','CARY','RALEIGH','WILLOW SPRING','WILLOW SPRINGS','ANGIER','YOUNGSVILLE','ROLESVILLE','KNIGHTDALE','WENDELL','ZEBULON','DURHAM','GARNER','HOLLY SPRING']
def split(a):
    a = ' '.join((a or '').upper().split()); z = None
    m = re.search(r',?\s*NC\s+(\d{5})(?:-\d{4})?$', a)
    if m: z = m.group(1); a = a[:m.start()].rstrip(', ')
    for t in sorted(TOWNS, key=len, reverse=True):
        if a.endswith(' ' + t): a = a[:-len(t)].rstrip(', '); break
    return a or None, z
def load_county():
    rows = list(csv.DictReader(open(TD/'work/county_keys.csv', newline='')))
    full, loose = C.defaultdict(list), C.defaultdict(list)
    for c in rows:
        if c['k_full']: e = (c['pin'], c['property_cid'], c['zip'] or None); full[c['k_full']].append(e); loose[c['k_loose']].append(e)
    return rows, full, loose
def match(full, loose, street, z):
    kf, kl, _ = addr_key(street) if street else (None, None, None)
    if not kf or kf.split()[0] == '0': return None, 'no_usable_address'
    cand = full.get(kf) or loose.get(kl)
    if not cand: return None, 'no_match'
    if z and any(e[2] == z for e in cand): cand = [e for e in cand if e[2] == z]
    pins = {p for p, _, _ in cand}; props = {pc for _, pc, _ in cand}
    if len(pins) == 1: return next(iter(pins)), ('unique' if len(props) == 1 else 'one_pin_multi_property')
    return None, 'ambiguous_multi_pin'
def targets():
    return list(csv.DictReader(open(G9/'wake-forest-no-permit.csv', newline='')))
