#!/usr/bin/env python3
"""Stream a DCAD Legacy 8.0.3x appraisal export ZIP (certified roll or roll-correction supplement; no extraction to disk)
and write tax-history gap tables for real property (prop_type_cd R):
  info.csv.gz   (APPRAISAL_INFO: values, cap, ag, exemption flags, owner mailing address, deed ref, subdivision)
  entity.csv.gz (APPRAISAL_ENTITY_INFO: per taxing unit assessed/taxable values, exemption amounts, freeze ceiling)
  abstract_subdv.csv.gz, entity_codes.csv.gz, header.txt
Field offsets: TP Legacy 8.0.32 layout (dcad/legacy8032-layout.json); 8.0.33 only appends fields after col 9812.
Usage: dcad_legacy_extract.py <zip> <out-dir> <layout.json>"""
import sys, os, json, zipfile, gzip, csv, io, collections
zp, out, layp = sys.argv[1:4]
lay = json.load(open(layp)); os.makedirs(out, exist_ok=True)
def F(table, names):
    m = {n: (s - 1, s - 1 + l) for n, s, l, d in lay[table]['fields']}
    return [(n, m[n]) for n in names]
INFO = F('Property', ['prop_id','prop_type_cd','prop_val_yr','sup_num','sup_action','geo_id','py_owner_id','py_owner_name','partial_owner',
  'py_addr_line1','py_addr_line2','py_addr_line3','py_addr_city','py_addr_state','py_addr_country','py_addr_zip','py_addr_zip_cass',
  'py_confidential_flag','py_address_suppress_flag','py_addr_ml_deliverable','situs_num','situs_street_prefx','situs_street','situs_street_suffix','situs_unit','situs_city','situs_zip',
  'legal_desc','abs_subdv_cd','hood_cd','block','tract_or_lot','legal_acreage','land_acres',
  'land_hstd_val','land_non_hstd_val','imprv_hstd_val','imprv_non_hstd_val','ag_use_val','ag_market','timber_use','timber_market',
  'appraised_val','ten_percent_cap','assessed_val','market_value','nhs_cap_loss','productivity_use_code','ownership_pct',
  'deed_book_id','deed_book_page','deed_dt','deed_num','imprv_state_cd','land_state_cd','entities',
  'hs_exempt','hs_qualify_yr','ov65_exempt','ov65_qualify_yr','ov65s_exempt','dp_exempt','dv1_exempt','dv2_exempt','dv3_exempt','dv4_exempt','dvhs_exempt','dvhss_exempt',
  'ex_exempt','ex366_exempt','ab_exempt','fr_exempt','pc_exempt','so_exempt','ch_exempt','eco_exempt','lih_exempt','arb_protest_flag'])
ENT = F('PropertyEntity', ['prop_id','prop_val_yr','sup_num','owner_id','entity_id','entity_cd','entity_name','assessed_val','taxable_val',
  'market_value','appraised_value','hs_cap','nhs_cap_loss','hs_amt','hs_state_amt','hs_local_amt','ov65_amt','dp_amt','dv_amt','dvhs_amt','ex_amt','ex366_amt',
  'ab_amt','fr_amt','pc_amt','so_amt','ch_amt','eco_amt','lve_amt','ag_use_val','ag_market_val','freeze_yr','freeze_ceiling','freeze_exmpt_type_cd','tax_increment_flag','tax_increment_zone_cd','partial_entity'])
z = zipfile.ZipFile(zp)
def member(sfx): return next((i for i in z.infolist() if i.filename.upper().endswith(sfx)), None)
hd = member('APPRAISAL_HEADER.TXT'); open(os.path.join(out, 'header.txt'), 'wb').write(z.read(hd) if hd else b'')
for sfx, name, l in (('APPRAISAL_ABSTRACT_SUBDV.TXT', 'abstract_subdv', 'AbstractSubdivision'), ('APPRAISAL_ENTITY.TXT', 'entity_codes', 'Entity')):
    m = member(sfx)
    if not m: continue
    fl = [(n, (s - 1, s - 1 + ln)) for n, s, ln, d in lay[l]['fields']]
    if name == 'entity_codes': fl.append(('entity_name', (17, 120)))
    with gzip.open(os.path.join(out, name + '.csv.gz'), 'wt', newline='') as g:
        w = csv.writer(g); w.writerow([n for n, _ in fl])
        for line in io.TextIOWrapper(z.open(m), encoding='latin-1'):
            w.writerow([line[a:b].strip() for _, (a, b) in fl])
st = collections.Counter(); real = set()
def run(sfx, fields, name, filt):
    m = member(sfx)
    with gzip.open(os.path.join(out, name + '.csv.gz'), 'wt', compresslevel=5, newline='') as g:
        w = csv.writer(g); w.writerow([n for n, _ in fields])
        for line in io.TextIOWrapper(z.open(m), encoding='latin-1'):
            st[name + '_lines'] += 1
            row = [line[a:b].strip() for _, (a, b) in fields]
            if not filt(row): continue
            w.writerow(row); st[name + '_rows'] += 1
            if st[name + '_lines'] % 200000 == 0: print(json.dumps(st), flush=True)
def info_filter(r):
    if r[1] != 'R': return False
    real.add(r[0]); return True
run('APPRAISAL_INFO.TXT', INFO, 'info', info_filter)
run('APPRAISAL_ENTITY_INFO.TXT', ENT, 'entity', lambda r: r[0] in real)
st['real_prop_ids'] = len(real); st['zip'] = os.path.basename(zp)
json.dump(st, open(os.path.join(out, 'stats.json'), 'w'), indent=1); print(json.dumps(st))
