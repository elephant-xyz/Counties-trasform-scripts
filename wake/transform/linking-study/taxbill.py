# Parse Real_Estate_Full853 fixed-width (853 chars) -> CSV of non-PII fields (no owner/mailing columns written).
import sys, zipfile, csv, io
F = [('tape_date',1,8),('account',9,18),('tax_year',19,22),('year_for',23,26),('billing_type',27,32),('account_type',33,35),('billing_class',76,77),
 ('billing_date',78,85),('city',86,98),('fire_district',99,111),('reid',123,129),('pin',144,153),('pin_ext',154,156),('exempt_code',558,560),
 ('tax_relief_code',561,561),('historic_deferred_code',562,562),('land_deferred_code',563,563),('late_list_pct',564,566),('late_list_value',567,577),
 ('building_value',599,609),('land_value',610,620),('tobacco_value',621,628),('tax_relief_value',629,640),('historic_deferred_value',641,651),
 ('land_deferred_value',652,662),('total_real_value',663,673),('total_personal_value',674,684),('net_billable_value',685,695),
 ('city_tax',696,707),('city_special_tax',708,719),('city_late_list',720,731),('city_veh_fee',732,738),('county_tax',739,750),('county_fire_tax',751,762),
 ('county_special_tax',763,774),('county_late_list',775,786),('county_recycle_fee',787,793),('total_billed',794,805),('total_principal_due',806,817),
 ('interest_due',818,829),('cost_due',830,841),('total_due',842,853)]
CENTS = {'city_tax','city_special_tax','city_late_list','city_veh_fee','county_tax','county_fire_tax','county_special_tax','county_late_list','county_recycle_fee','total_billed','total_principal_due','interest_due','cost_due','total_due'}
z = zipfile.ZipFile(sys.argv[1]); w = csv.writer(sys.stdout); w.writerow([f[0] for f in F] + ['reclen'])
for name in z.namelist():
    print('member', name, z.getinfo(name).file_size, file=sys.stderr)
    for raw in io.TextIOWrapper(z.open(name), encoding='latin-1', newline=''):
        line = raw.rstrip('\r\n')
        if not line.strip(): continue
        out = []
        for n, a, b in F:
            v = line[a-1:b].strip()
            if n in CENTS and v:
                try: v = '%.2f' % (int(v) / 100)
                except ValueError: pass
            out.append(v)
        w.writerow(out + [len(line)])
