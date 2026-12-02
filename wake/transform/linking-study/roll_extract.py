# Stream an old roll xlsx (REALINFO sheet) to CSV of non-PII columns only (owner and mailing columns 0-4 are skipped).
import sys, json, subprocess, csv
KEEP = {5:'reid',6:'card',7:'ncards',17:'land_sale_price',18:'land_sale_date',21:'total_sale_price',22:'total_sale_date',23:'bldg_value',24:'land_value',
        25:'pin_raw',29:'billing_class',32:'deed_book',33:'deed_page',34:'deed_date',78:'land_deferred',80:'historic_deferred',82:'sale_flag',83:'land_flag',84:'type_use',85:'phys_city'}
p = subprocess.Popen([sys.executable, '-I', sys.argv[2], sys.argv[1]], stdout=subprocess.PIPE, text=True)
w = csv.writer(sys.stdout); w.writerow(list(KEEP.values())); first = True
for l in p.stdout:
    d = json.loads(l)
    if first: first = False; continue
    v = d['v']; w.writerow([v.get(str(k)) for k in KEEP])
