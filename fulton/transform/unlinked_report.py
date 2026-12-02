import json,csv,sys,collections,re
sys.argv=[sys.argv[0]]+sys.argv[1:]
W,CSVP=sys.argv[1:3]
src=open(__import__('os').path.join(__import__('os').path.dirname(__import__('os').path.abspath(__file__)),'link.py')).read(); exec('import re\n'+src[src.index('SUF = '):src.index('# ---------- Fulton reference data')])
streets_atl=set(); streets_all=set()
for line in open(W+'/gis/taxparcels.jsonl'):
    a=json.loads(line); s=norm(' '.join(x for x in [a.get('AddrPreDir'),a.get('AddrStreet'),a.get('AddrSuffix'),a.get('AddrPosDir')] if x))
    streets_all.add(s)
    if (a.get('TaxDist') or '').startswith('05'): streets_atl.add(s)
for line in open(W+'/gis/addrpoints.jsonl'):
    a=json.loads(line)
    if a.get('Label'):
        s=norm(a['Label']).split(' ',1)[-1]; streets_all.add(s)
        if a.get('City')=='Atlanta': streets_atl.add(s)
rows={r['RECORD ID']:r for r in csv.DictReader(open(CSVP,encoding='utf-8-sig'))}
U=json.load(open(W+'/work/unlinked.json'))
c=collections.Counter()
DEKALB_ZIPS={'30002','30030','30032','30033','30079','30317','30319','30329','30345','30340','30341','30338','30360','30083','30035','30034','30058','30084','30087','30088'}
for u in U:
    r=rows[u['rid']]; parts=[p.strip() for p in (r['ADDR FULL LINE#'] or '').split(',')]
    base=norm(parts[0]) if parts[0] else ''; st=base.split(' ',1)[-1] if ' ' in base else ''
    z=re.findall(r'(\d{5})$',r['ADDR FULL LINE#'] or ''); z=z[0] if z else ''
    sub = 'street_in_fulton_atlanta' if st in streets_atl else ('street_elsewhere_in_fulton' if st in streets_all else 'street_not_in_fulton')
    c[(u['reason'],sub)]+=1
    if sub=='street_not_in_fulton': c[('street_not_in_fulton','dekalb_zip' if z in DEKALB_ZIPS else 'other_zip')]+=1
for k,v in sorted(c.items()): print(k,v)
