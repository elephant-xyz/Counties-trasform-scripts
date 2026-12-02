# Sample-verify canonical join tiers: fetch the permit page (1 request/s) and compare its printed parcel with the join.
import os, sys, json, gzip, random, re, time, collections, subprocess
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'capture')); import webpermit as wp
W = os.environ['MECKLENBURG_WORK_DIR']; OUT = W + '/work/sweep/a1/verify'
assert subprocess.run(['curl', '-s', '-m', '8', 'https://ipinfo.io/country'], capture_output=True, text=True).stdout.strip() == 'US'
rows = [json.loads(l) for l in gzip.open(sys.argv[1], 'rt')]; by = collections.defaultdict(list)
for r in rows:
    if r.get('join', '').startswith('T') and r.get('object_id'): by[r['join']].append(r)
random.seed(7); c = wp.Client(); res = collections.Counter(); bad = []
for tier, n in (('T1_canonical', 12), ('T2_any_town', 10), ('T3_building_no_unit', 10)):
    for r in random.sample(by[tier], min(n, len(by[tier]))):
        st, p = c.get(f"Default.aspx?PossePresentation={r['kind'].replace('pending', '')}&PosseObjectId={r['object_id']}"); time.sleep(1)
        gzip.open(f"{OUT}/{r['permit']}.html.gz", 'wb').write(p.encode()); t = wp.text(p); m = re.search(r'Parcel # ([0-9A-Z]{8})\b', t)
        ok = bool(m) and m.group(1) == r['parcel']; res[tier + (':match' if ok else ':no_parcel' if not m else ':MISMATCH')] += 1
        if not ok: bad.append((tier, r['permit'], r['address'], r['parcel'], m.group(1) if m else None))
print(json.dumps(dict(res))); [print(b) for b in bad]
