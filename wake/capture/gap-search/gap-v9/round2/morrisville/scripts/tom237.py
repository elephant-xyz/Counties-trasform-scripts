# Breakdown of Morrisville tom_permit_data rows (improvement types) whose PIN is missing or not a current parcel.
import json, re, sys, collections as C, runpy
from pathlib import Path
sys.argv = ['link.py']; g = runpy.run_path(str(Path(__file__).parent / 'link.py'))
pool, parcels, addr_match, pip, cid2pin, pinprops, T, improvement = (g[k] for k in ('pool','parcels','addr_match','pip','cid2pin','pinprops','T','improvement'))
out = C.Counter()
for i, r in enumerate(pool):
    if not r['source'].startswith('morrisville') or not improvement(r): continue
    pin = r['pin_src'] if r['pin_src'] and re.fullmatch(r'\d{10}', r['pin_src']) else None
    if pin in parcels: continue
    if not r['x']: out['no_point'] += 1; continue
    apin, acls = addr_match(r['street'], r['zip']); ppin = cid2pin.get(pip.get(i))
    if apin and ppin and apin == ppin and apin in parcels:
        tc = [c for c in pinprops[apin] if c in T]
        out['agree -> target (rule b candidate)' if tc and len(pinprops[apin]) == 1 else 'agree -> target on shared condo PIN' if tc else 'agree -> property already has a permit (not a target)'] += 1
    else: out[f'not agree: address {acls}, polygon {"found" if ppin else "none"}' + ('' if not (apin and ppin) else ' (different PINs)')] += 1
print(json.dumps(out, indent=1)); json.dump(out, open(Path(__file__).parent.parent / 'work/tom-237-breakdown.json', 'w'), indent=1)
