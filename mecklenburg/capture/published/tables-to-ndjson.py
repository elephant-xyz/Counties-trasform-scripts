# Published county tables (parquet) -> base/county-tables/ndjson/<table>.ndjson, ordered by property and original row order.
# Run: uv run --with duckdb python capture/published/tables-to-ndjson.py
import duckdb, json, os
W = os.environ['MECKLENBURG_WORK_DIR']; T = os.path.join(W, 'base', 'county-tables'); os.makedirs(os.path.join(T, 'ndjson'), exist_ok=True)
c = duckdb.connect(); c.sql("set preserve_insertion_order=true; set memory_limit='12GB'; set threads=6")
for name in json.load(open(os.path.join(T, 'tables-root.json')))['tables']:
    out = os.path.join(T, 'ndjson', name + '.ndjson')
    if os.path.exists(out): continue
    c.sql(f"copy (select * exclude (filename, file_row_number) from read_parquet('{T}/{name}-*.parquet', file_row_number=true, filename=true) order by property_cid, filename, file_row_number) to '{out}.tmp' (format json)")
    os.rename(out + '.tmp', out); print(name, os.path.getsize(out), flush=True)
print('NDJSON_DONE')
