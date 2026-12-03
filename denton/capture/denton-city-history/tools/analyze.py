import json,sys,collections,re,os
PROF=sys.argv[1]; INTERNAL=sys.argv[2]; DCAD=sys.argv[3]; OUT=sys.argv[4]
norm=lambda s: re.sub(r'\s+','',str(s or '')).upper()
# CKAN yearly (already ingested)
yr_set=set(); yr_year=collections.Counter(); yr_apn={}
for l in open(INTERNAL):
    d=json.loads(l); n=norm(d['permit_no']); yr_set.add(n); yr_year[(d['row'].get('ISSUED_DATE') or '')[:4]]+=1; yr_apn[n]=d.get('site_apn')
recs=[json.loads(l) for l in open(os.path.join(PROF,'records.jsonl'))]
SRC={'building-inspections-monthly-permit-report':'monthly','building-inspections-weekly-permit-report':'weekly','building-safety-yearly-permits':'yearly_redownload','ffbf8782-b192-4f73-89e3-2a6167a60cc5':'release_log'}
by=collections.defaultdict(lambda: collections.defaultdict(set)); rows=collections.defaultdict(collections.Counter)
first_issue={}; apn={}; field=collections.defaultdict(collections.Counter)
for r in recs:
    s=SRC[r['src']]; n=norm(r['permit_no']); y=(r.get('issued') or '????')[:4]
    if y.startswith('UNP'): y='unparsed'
    by[s][y].add(n); rows[s][y]+=1
    if s in('monthly','weekly'):
        if n not in first_issue or (r.get('issued') or '9')<first_issue[n]: first_issue[n]=r.get('issued')
        if r.get('site_apn'): apn.setdefault(n,r['site_apn'])
    f=field[s]; f['rows']+=1
    for k in ('site_apn','has_contractor','has_value','has_desc','status','type'):
        if r.get(k): f[k]+=1
res={'per_source':{}, 'ckan_yearly_ingested':{'rows':sum(yr_year.values()),'distinct_permit_no':len(yr_set),'by_year':dict(sorted(yr_year.items()))}}
for s,d in by.items():
    allp=set().union(*d.values())
    res['per_source'][s]={'rows':sum(rows[s].values()),'distinct_permit_no':len(allp),'in_ckan_yearly':len(allp&yr_set),'not_in_ckan_yearly':len(allp-yr_set),
        'by_issue_year':{y:{'rows':rows[s][y],'distinct':len(d[y]),'in_ckan_yearly':len(d[y]&yr_set),'new':len(d[y]-yr_set)} for y in sorted(d)},
        'field_fill':dict(field[s])}
city_hist=set(first_issue)  # monthly+weekly
city_all=city_hist|yr_set
res['union']={'monthly_weekly_distinct':len(city_hist),'new_vs_ckan_yearly':len(city_hist-yr_set),'all_city_distinct':len(city_all)}
nyear=collections.Counter((v or '????')[:4] for k,v in first_issue.items() if k not in yr_set)
res['union']['new_by_first_issue_year']=dict(sorted(nyear.items()))
# DCAD C05
dc=collections.defaultdict(set); dcp={}; dcrows=collections.Counter(); dcblank=collections.Counter()
tok=re.compile(r'\d{4}-\d{4}')
for l in open(DCAD):
    d=json.loads(l)
    if d.get('issuer')!='C05': continue
    y=(d.get('issueDate') or '')[:4] or 'blank'
    n=norm(d.get('permitNumber'))
    dc[y].add(n); dcrows[y]+=1
    if not n: dcblank[y]+=1
    else: dcp.setdefault(n,set()).add(d.get('pID'))
cov={}
tot=collections.Counter()
for y in sorted(dc):
    s=dc[y]; s_nonblank={x for x in s if x}
    a=len(s_nonblank&yr_set); b=len(s_nonblank&city_hist); c=len(s_nonblank&city_all)
    tokonly=sum(1 for x in s_nonblank-city_all if any(t in city_all for t in tok.findall(x)))
    cov[y]={'dcad_rows':dcrows[y],'dcad_distinct_permit_no':len(s_nonblank),'dcad_rows_blank_permit_no':dcblank[y],'in_ckan_yearly':a,'in_monthly_weekly':b,'in_any_city':c,
            'share_any_city':round(c/len(s_nonblank),4) if s_nonblank else None,'share_ckan_yearly':round(a/len(s_nonblank),4) if s_nonblank else None,
            'dcad_only':len(s_nonblank)-c,'dcad_only_but_contains_city_number_token':tokonly}
    for k in ('dcad_rows','dcad_rows_blank_permit_no','dcad_distinct_permit_no','in_any_city','in_ckan_yearly','in_monthly_weekly'): tot[k]+=cov[y][k]
res['dcad_c05_coverage_by_issue_year']=cov; res['dcad_c05_totals']=dict(tot)
# pID agreement for exact matches
agree=collections.Counter()
for n,pids in dcp.items():
    a=apn.get(n) or yr_apn.get(n)
    if n in city_all and a:
        a2=re.sub(r'^R','',str(a))
        agree['same' if a2 in {str(p) for p in pids} else ('temp' if a2.upper().startswith('TEMP') else 'differs')]+=1
    elif n in city_all: agree['city_no_apn']+=1
res['dcad_pid_vs_city_site_apn_for_exact_number_matches']=dict(agree)
# reverse: city permits since 2007 not in DCAD
dset=set().union(*dc.values())
rev=collections.Counter(); revn=collections.Counter()
for n,v in first_issue.items():
    y=(v or '????')[:4]; rev[y]+=1
    if n in dset: revn[y]+=1
res['monthly_weekly_permits_found_in_dcad_by_year']={y:{'city':rev[y],'in_dcad':revn[y]} for y in sorted(rev)}
json.dump(res,open(OUT,'w'),indent=1)
print(json.dumps(res['union']),json.dumps(res['dcad_c05_totals']))
for y,v in cov.items(): print(y,v)
