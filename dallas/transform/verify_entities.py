import sys, json, duckdb, collections, importlib.util
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.argv = ['build_full.py', 'county', '--only', '/dev/null']
# reuse to_entity / cid_ok without running the build: exec only the helper section
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'build_full.py')).read()
helpers = src[src.index('rules = json.load'):src.index('def tables_for')]
import published_lib as P, dagjson, os
WD = P.WD
g = {'json': json, 'P': P, 'dagjson': dagjson, 'WD': WD}
exec(helpers, g)
T = os.environ['DALLAS_WORKDIR'] + '/published/tables/county'
for cls in sys.argv_classes if False else ['property','lot','parcel','address','company','deed','person','geometry','layout','structure','utility','tax','sales_history']:
    f = f'{T}/{cls}.part0.parquet'
    if not os.path.exists(f): print(cls, 'not downloaded'); continue
    cur = duckdb.sql(f"select * from '{f}' using sample 20000 rows")
    cols = cur.columns; ok = bad = 0; ex = None
    for t in cur.fetchall():
        r = dict(zip(cols, t)); o = g['to_entity'](cls, r)
        if g['cid_ok'](o, r['cid']) is not None: ok += 1
        else:
            bad += 1; ex = ex or json.dumps(o)[:600]
    print(cls, ok, bad, ex)
