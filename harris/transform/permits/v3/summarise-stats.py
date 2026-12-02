import json,sys
d=json.load(open(sys.argv[1]))
for k in ['issuer_rows','issuer_joined','hcad_rows_kept','permit_rows','parcels_with_permits','parcels_with_permits_in_roll','unjoined','v3_new_parcels']: print(k,d[k])
for j,v in d['by_jurisdiction'].items():
  if v.get('rows'): print(j,{k:x for k,x in v.items() if x and k not in ('source_role',)})
