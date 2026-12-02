import sys, json, os, shutil
# usage: python tests/test_reconstruct.py <DCAD account> <out dir>  (rebuilds one published property from Atlas blocks)
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "transform"))
import published_lib as P
import duckdb
acct = sys.argv[1]; out = sys.argv[2]
c = duckdb.connect()
row = c.sql(f"""select p.property_cid, pr."{P.COUNTY_SCHEMA}", pr."{P.SEED_SCHEMA}" from '{P.WD}/published/county_property.parquet' p
 join '{P.WD}/published/county_properties.parquet' pr using(property_cid) where p.request_identifier='{acct}'""").fetchall()[0]
pcid, county_root, seed_root = row
w = P.Writer()
label, rels = P.unpack_group(w, P.SEED_SCHEMA, seed_root)
w.files[P.SEED_SCHEMA + ".json"] = {"label": label, "relationships": rels}
label, rels = P.unpack_group(w, P.COUNTY_SCHEMA, county_root)
w.files[P.COUNTY_SCHEMA + ".json"] = {"label": label, "relationships": rels}
d = os.path.join(out, acct); shutil.rmtree(d, ignore_errors=True)
w.write(d)
print(pcid, len(w.files))
