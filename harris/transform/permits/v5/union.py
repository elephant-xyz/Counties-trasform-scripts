"""Union of the new-account lists measured in v5 (work/new-*.txt), each already net of the v4 set (work/have-v4.txt)."""
import sys, os, json
sys.path.insert(0, os.path.dirname(__file__)); import v5lib
order = ['relink', 'culvert', 'ereport-live', 'sold-excluded-MH', 'bunker-hill', 'spring-valley']
have = v5lib.have(); got = set(); out = {}
for n in order:
    s = set(open(f'{v5lib.V5}/work/new-{n}.txt').read().split()); assert not (s & have)
    out[n] = {'new_accounts': len(s), 'not_counted_above': len(s - got)}; got |= s
out['union'] = len(got); out['points'] = round(100 * len(got) / v5lib.DENOM, 3); out['v4_baseline_used'] = len(have)
out['coverage_after'] = round(100 * (len(have) + len(got)) / v5lib.DENOM, 2)
json.dump(out, open(f'{v5lib.V5}/work/union-counts.json', 'w'), indent=1); print(json.dumps(out, indent=1))
