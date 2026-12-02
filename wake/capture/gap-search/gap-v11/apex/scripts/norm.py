"""Round-2 address normaliser, copied from gap-v9/round2/wake-forest/scripts/norm.py with the town tail changed to Apex-area towns.
strip trailing city/state/ZIP and junk words, leading zeros on the house number, unit words (#, UNIT, STE, SUITE, APT, BLDG,
'Unit:'), and a trailing unit token after the street type. Returns (num, predir, name, stype, postdir, unit, multi_unit_flag)."""
import re
SUF = {'STREET':'ST','ST':'ST','DRIVE':'DR','DR':'DR','ROAD':'RD','RD':'RD','LANE':'LN','LN':'LN','COURT':'CT','CT':'CT','CIRCLE':'CIR','CIR':'CIR','CR':'CIR',
 'AVENUE':'AVE','AVE':'AVE','AV':'AVE','PLACE':'PL','PL':'PL','WAY':'WAY','WY':'WAY','TRAIL':'TRL','TRL':'TRL','TR':'TRL','PARKWAY':'PKWY','PKWY':'PKWY','PKY':'PKWY',
 'BOULEVARD':'BLVD','BLVD':'BLVD','TERRACE':'TER','TER':'TER','LOOP':'LOOP','LP':'LOOP','COVE':'CV','CV':'CV','RUN':'RUN','PATH':'PATH','PT':'PT','POINT':'PT',
 'HIGHWAY':'HWY','HWY':'HWY','SQUARE':'SQ','SQ':'SQ','CROSSING':'XING','XING':'XING','PASS':'PASS','BEND':'BND','BND':'BND','RIDGE':'RDG','RDG':'RDG',
 'GLEN':'GLN','GLN':'GLN','HILL':'HL','HL':'HL','HOLLOW':'HOLW','HOLW':'HOLW','LANDING':'LNDG','LNDG':'LNDG','ROW':'ROW','WALK':'WALK','CHASE':'CHASE',
 'GREEN':'GRN','GRN':'GRN','PIKE':'PIKE','EXTENSION':'EXT','EXT':'EXT','ALLEY':'ALY','ALY':'ALY','TRACE':'TRCE','TRCE':'TRCE','VIEW':'VW','VW':'VW',
 'CREST':'CRST','CRST':'CRST','KNOLL':'KNL','KNL':'KNL','SPUR':'SPUR','CLOSE':'CLOSE','GATE':'GATE','MEWS':'MEWS','PLAZA':'PLZ','PLZ':'PLZ','EXPRESSWAY':'EXPY','EXPY':'EXPY','FWY':'FWY',
 'BYPASS':'BYP','BYP':'BYP','CROSS':'XING'}
DIRS = {'N':'N','S':'S','E':'E','W':'W','NORTH':'N','SOUTH':'S','EAST':'E','WEST':'W','NE':'NE','NW':'NW','SE':'SE','SW':'SW'}
UNITW = {'UNIT','APT','STE','SUITE','BLDG','#','LOT','SP','SPACE','RM','FL','UNIT:'}
TAIL = re.compile(r'[, ]+(APEX|NEW HILL|CARY|HOLLY SPRINGS|RALEIGH|MORRISVILLE|FUQUAY VARINA|FUQUAY-VARINA|WAKE FOREST)\s*(,?\s*NC)?\s*$')
JUNK = re.compile(r'\bTEST GIS\b')
def norm(line):
    if not line: return None
    s = ' '.join(line.upper().split())
    s = re.sub(r',?\s*NC\s+\d{5}(-?\d{4})?\s*$', '', s); s = re.sub(r'\s+\d{5}(\d{4})?\s*$', '', s)
    s = TAIL.sub('', s); s = s.split(',')[0]; s = JUNK.sub(' ', s)
    s = s.replace('UNIT:', ' UNIT ')
    multi = bool(re.search(r'\d+\s*-\s*\d+\s*$|[A-Z0-9]+/[A-Z0-9]+', s.split(' ', 1)[1] if ' ' in s else ''))
    s = re.sub(r'[^A-Z0-9#/ -]', ' ', s); s = re.sub(r'#', ' # ', s); t = s.split()
    if not t or not re.match(r'^\d+[A-Z]?$', t[0]): return None
    num = t[0].lstrip('0'); m = re.match(r'^(\d+)([A-Z]?)$', num or '0'); num = m.group(1) if num else '0'; rest = t[1:]
    unit = None
    for i, w in enumerate(rest):
        if w in UNITW and i > 0: unit = ' '.join(rest[i+1:]) or None; rest = rest[:i]; break
    last = max([i for i, w in enumerate(rest) if w in SUF and i > 0] or [-1]); stype = None; post = None
    if last >= 0:
        tail = rest[last+1:]
        if tail and tail[0] in DIRS: post = DIRS[tail[0]]; tail = tail[1:]
        if tail and unit is None: unit = ' '.join(tail)
        stype = SUF[rest[last]]; rest = rest[:last]
    pre = None
    if len(rest) > 1 and rest[0] in DIRS: pre = DIRS[rest[0]]; rest = rest[1:]
    name = ''.join(rest)
    if unit: unit = unit.replace('-', ' ').strip(); unit = ' '.join(u.lstrip('0') or '0' for u in unit.split())
    return {'num': num, 'pre': pre, 'name': name, 'stype': stype, 'post': post, 'unit': unit or None, 'multi': multi, 'words': rest}
def kfull(n): return f"{n['num']}|{n['pre'] or ''}|{n['name']}|{n['stype'] or ''}|{n['post'] or ''}" if n else None
def kloose(n): return f"{n['num']}|{n['name']}" if n else None
