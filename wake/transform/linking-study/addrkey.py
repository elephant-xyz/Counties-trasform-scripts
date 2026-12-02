# Address keys: addrkey.py <in.csv> <addr_col> <out.csv>  -> adds k_full (num+dir+name+type), k_loose (num+name), unit
import sys, csv, re
SUF = {'STREET':'ST','ST':'ST','DRIVE':'DR','DR':'DR','ROAD':'RD','RD':'RD','LANE':'LN','LN':'LN','COURT':'CT','CT':'CT','CIRCLE':'CIR','CIR':'CIR','CR':'CIR',
 'AVENUE':'AVE','AVE':'AVE','AV':'AVE','PLACE':'PL','PL':'PL','WAY':'WAY','WY':'WAY','TRAIL':'TRL','TRL':'TRL','TR':'TRL','PARKWAY':'PKWY','PKWY':'PKWY','PKY':'PKWY',
 'BOULEVARD':'BLVD','BLVD':'BLVD','TERRACE':'TER','TER':'TER','LOOP':'LOOP','LP':'LOOP','COVE':'CV','CV':'CV','RUN':'RUN','PATH':'PATH','PT':'PT','POINT':'PT',
 'HIGHWAY':'HWY','HWY':'HWY','SQUARE':'SQ','SQ':'SQ','CROSSING':'XING','XING':'XING','PASS':'PASS','BEND':'BND','BND':'BND','RIDGE':'RDG','RDG':'RDG',
 'GLEN':'GLN','GLN':'GLN','HILL':'HL','HL':'HL','HOLLOW':'HOLW','HOLW':'HOLW','LANDING':'LNDG','LNDG':'LNDG','ROW':'ROW','WALK':'WALK','CHASE':'CHASE',
 'GREEN':'GRN','GRN':'GRN','PIKE':'PIKE','EXTENSION':'EXT','EXT':'EXT','ALLEY':'ALY','ALY':'ALY','TRACE':'TRCE','TRCE':'TRCE','VIEW':'VW','VW':'VW',
 'CREST':'CRST','CRST':'CRST','KNOLL':'KNL','KNL':'KNL','SPUR':'SPUR','CLOSE':'CLOSE','GATE':'GATE','MEWS':'MEWS','PLAZA':'PLZ','PLZ':'PLZ','EXPRESSWAY':'EXPY','EXPY':'EXPY','FWY':'FWY'}
DIR = {'N':'N','S':'S','E':'E','W':'W','NORTH':'N','SOUTH':'S','EAST':'E','WEST':'W','NE':'NE','NW':'NW','SE':'SE','SW':'SW'}
UNITW = {'UNIT','APT','STE','SUITE','BLDG','#','LOT','SP','SPACE','RM','FL'}
def key(line):
    if not line: return None, None, None
    s = line.upper().split(',')[0]
    s = re.sub(r'[^A-Z0-9# ]', ' ', s); s = re.sub(r'#', ' # ', s); t = s.split()
    if not t or not re.match(r'^\d+[A-Z]?$', t[0]): return None, None, None
    num = re.match(r'^\d+', t[0]).group(0); rest = t[1:]
    # cut at unit word
    for i, w in enumerate(rest):
        if w in UNITW and i > 0: unit = ' '.join(rest[i+1:]) or None; rest = rest[:i]; break
    else: unit = None
    # last street-type token ends the street; anything after (except a post-directional) is unit
    last = max([i for i, w in enumerate(rest) if w in SUF and i > 0] or [-1])
    if last >= 0:
        tail = rest[last+1:]; post = []
        if tail and tail[0] in DIR: post = [DIR[tail[0]]]; tail = tail[1:]
        if tail and unit is None: unit = ' '.join(tail)
        rest = rest[:last] + [SUF[rest[last]]] + post
    rest = [DIR.get(w, w) if i == 0 or i == len(rest) - 1 else w for i, w in enumerate(rest)]
    name = [w for i, w in enumerate(rest) if not ((i == 0 or i == len(rest) - 1) and w in DIR.values()) and not (i == len(rest)-1 and w in SUF.values())]
    if not name: name = rest
    return num + ' ' + ' '.join(rest), num + ' ' + ''.join(name), unit
inp, col, outp = sys.argv[1:4]
r = csv.DictReader(open(inp)); w = csv.writer(open(outp, 'w', newline=''))
w.writerow(r.fieldnames + ['k_full', 'k_loose', 'unit'])
for row in r:
    kf, kl, u = key(row[col]); w.writerow([row[f] for f in r.fieldnames] + [kf, kl, u])
