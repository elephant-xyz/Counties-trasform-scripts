"""HCAD-only improvement facts on accounts with no permit in v4 (NOT issuer permits): building_res/building_other
yr_remodel, and permits.txt rows with agency 000 / blank (HCAD's own field-check notes) in work categories."""
import sys, os, csv, collections, json
sys.path.insert(0, os.path.dirname(__file__)); import v5lib
S = f'{v5lib.R}/repair/harris-tx/source/full'; have = v5lib.have()
roll = set(l.split('\t', 1)[0] for l in open(v5lib.ROLL)); rm = set(); rm2010 = set()
for f in ('building_res.txt', 'building_other.txt'):
    r = csv.reader(open(f'{S}/Real_building_land/{f}', encoding='latin1'), delimiter='\t', quoting=csv.QUOTE_NONE); H = [h.strip() for h in next(r)]; i = H.index('yr_remodel')
    for row in r:
        if len(row) <= i: continue
        y = row[i].strip(); a = row[0].strip()
        if y.isdigit() and 1900 <= int(y) <= 2026 and a in roll and a not in have:
            rm.add(a)
            if int(y) >= 2010: rm2010.add(a)
WORK = {'07', '10', '11', '12', '13', '14', '15', '17', '20', '21', '30', '31'}
r = csv.reader(open(f'{S}/Real_acct_owner/permits.txt', encoding='latin1'), delimiter='\t', quoting=csv.QUOTE_NONE); H = next(r); ix = {h: i for i, h in enumerate(H)}
fc = set()
for row in r:
    if len(row) < len(H): continue
    a = row[0].strip()
    if a in have or a not in roll: continue
    if row[ix['agency_id']].strip() in ('', '000') and row[ix['permit_type']].strip() in WORK: fc.add(a)
u = rm | fc
print(json.dumps({'yr_remodel_accounts_not_in_v4': len(rm), 'of_which_remodel_2010_or_later': len(rm2010), 'hcad_field_check_rows_work_categories_accounts': len(fc), 'union': len(u), 'union_points': round(100 * len(u) / v5lib.DENOM, 2)}))
open(f'{v5lib.V5}/work/new-hcad-assessor-facts.txt', 'w').write('\n'.join(sorted(u)) + '\n')
