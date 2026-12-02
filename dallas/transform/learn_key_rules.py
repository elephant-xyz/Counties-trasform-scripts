"""Learn, per lexicon class, which keys the published transform always writes (even as null)
and which it writes only when non-null, from published county blocks fetched into work/ladder.db.
Required schema keys are always 'always'."""
import os
import sqlite3, json, sys, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import published_lib as P
L = lambda x: x['/'] if isinstance(x, dict) else x
con = sqlite3.connect(os.environ['DALLAS_WORKDIR'] + '/work/ladder.db')
present = collections.defaultdict(collections.Counter); nullseen = collections.defaultdict(set); n = collections.Counter()
for _, body in con.execute("select cid, body from blocks"):
    b = json.loads(body)
    cls = {}
    for key, val in b['relationships'].items():
        (fc, tc), _ = P.rel_classes(P.COUNTY_SCHEMA, key)
        for it in (val if isinstance(val, list) else [val]):
            cls[L(it['from'])] = fc; cls[L(it['to'])] = tc
    for k, e in b['entities'].items():
        c = cls[k]; n[c] += 1
        for kk, v in e.items():
            present[c][kk] += 1
            if v is None: nullseen[c].add(kk)
rules = {}
for c in set(list(n) + ['property_improvement', 'property']):
    req = set(P.schema(P.MANIFEST[c]['ipfsCid']).get('required', []))
    always = {k for k, m in present[c].items() if m == n[c] and k in nullseen[c]} | req
    sometimes = {k for k in present[c] if k not in always}
    rules[c] = {"always": sorted(always), "sometimes": sorted(sometimes), "samples": n[c]}
json.dump(rules, open(os.environ['DALLAS_WORKDIR'] + '/work/key_rules.json', 'w'), indent=1)
for c, r in sorted(rules.items()): print(c, r['samples'], 'always', r['always'])
