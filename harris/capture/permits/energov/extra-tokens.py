# Second-pass keywords for an EnerGov tenant: street-name tokens seen in the harvested permits' own site addresses
# (Address.AddressLine2) that were not searched yet. usage: python3 -I extra-tokens.py <source/tenant> <first-pass tokens> <out>
import json, gzip, glob, re, sys
d, first, out = sys.argv[1:4]
done = set(l.strip() for l in open(first) if l.strip())
STOP = {'EAST','WEST','NORTH','SOUTH','ST','RD','DR','LN','AVE','BLVD','CT','CIR','PKWY','HWY','FWY','WAY','TRL','PL','LOOP','THE','AND','OLD','NEW','SAN','SAINT'}
toks = {}
files = glob.glob(f'{d}/page-*.json') + glob.glob(f'{d}/kw/*.json.gz')
for f in files:
    j = json.loads(gzip.open(f).read()) if f.endswith('.gz') else json.load(open(f))
    for r in j['Result']['EntityResults']:
        s = ((r.get('Address') or {}).get('AddressLine2') or '').upper()
        w = [t for t in re.split(r'[^A-Z0-9]+', s) if len(t) >= 3 and not t.isdigit() and t not in STOP]
        if w:
            t = max(w, key=len)
            if t not in done: toks[t] = toks.get(t, 0) + 1
open(out, 'w').write('\n'.join(sorted(toks)) + '\n')
print(len(toks), 'new tokens')
