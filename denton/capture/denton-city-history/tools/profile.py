import sys,os,json,re,datetime,collections,hashlib
sys.path.insert(0,sys.argv[1]); import rdr
RAW=sys.argv[2]; OUT=sys.argv[3]
man={}
for l in open(os.path.join(RAW,'manifest.jsonl')):
    m=json.loads(l)
    if m.get('status')==200: man[m['path']]=m
CANON={'completed_date':'issued','inspectiontype':'type','result':'status','release_log_notes':'description','issued_date':'issued','issued':'issued','permit_category':'type','permittype':'type','permit_subtype':'subtype','permitsubtype':'subtype','status':'status','permit_no':'permit_no','site_addr':'site_addr','site_apn':'site_apn','permit_name':'description','description':'description','owner_name':'owner_name','contractor_name':'contractor_name','job_value':'job_value','jobvalue':'job_value','fees_charged':'fees_charged','fees_paid':'fees_paid'}
def pdate(v):
    if v is None or v=='': return None
    if isinstance(v,datetime.datetime): return v.date().isoformat()
    if isinstance(v,datetime.date): return v.isoformat()
    s=str(v).strip()
    for f in ('%Y-%m-%d','%m/%d/%Y','%m/%d/%Y %H:%M:%S','%m/%d/%Y %I:%M:%S %p','%Y-%m-%d %H:%M:%S','%Y-%m-%dT%H:%M:%S'):
        try: return datetime.datetime.strptime(s[:len(datetime.datetime.now().strftime(f))] if False else s,f).date().isoformat()
        except: pass
    m=re.match(r'(\d{4}-\d{2}-\d{2})',s)
    if m: return m.group(1)
    return 'UNPARSED:'+s[:30]
files=[]; recs=[]
for path,m in sorted(man.items()):
    fp=os.path.join(RAW,path); pk=m['package']
    info={'path':path,'package':pk,'resource_name':m['resource_name'],'sha256':m['sha256'],'bytes':m['bytes'],'fetched_at_utc':m['fetched_at_utc']}
    if fp.endswith('.pdf'):
        import pypdf
        txt='\n'.join(p.extract_text() for p in pypdf.PdfReader(fp).pages)
        lines=txt.split('\n'); n=0
        for i,l in enumerate(lines):
            if re.fullmatch(r'\d{4}-\d{4}',l.strip()) and i+1<len(lines) and re.fullmatch(r'\d{1,2}/\d{1,2}/\d{4}',lines[i+1].strip()):
                recs.append({'src':pk,'file':path,'permit_no':l.strip(),'issued':pdate(lines[i+1].strip()),'site_apn':None}); n+=1
        tot=re.search(r'(\d+) Permits Issued from',txt)
        info.update(kind='pdf',rows=n,stated_total=int(tot.group(1)) if tot else None,header='PDF report: Permit No./Issued, Type/Sub-Type/Status, Site Address and Parcel No., Owner and Contractor, Valuation, Total Fees, Fees Paid')
        files.append(info); continue
    try: kind,sheets=rdr.read_rows(fp)
    except Exception as e:
        info.update(kind='error',error=str(e)[:200]); files.append(info); continue
    info['kind']=kind; info['sheets']=[]
    nrow=0; dates=[]
    for sname,rows in sheets:
        # find header row
        hi=None
        for i,r in enumerate(rows[:10]):
            low=[str(x).strip().lower() if x is not None else '' for x in r]
            if 'permit_no' in low: hi=i; break
        if hi is None:
            info['sheets'].append({'name':sname,'rows':len(rows),'header':None,'first':[str(x) for x in (rows[0] if rows else [])][:15]}); continue
        hdr=[str(x).strip() if x is not None else '' for x in rows[hi]]
        cmap={i:CANON.get(h.lower(),h.lower()) for i,h in enumerate(hdr) if h}
        n=0
        for r in rows[hi+1:]:
            d={cmap[i]:r[i] for i in cmap if i<len(r)}
            pn=d.get('permit_no')
            if pn is None or str(pn).strip()=='': continue
            n+=1
            rec={'src':pk,'file':path,'permit_no':str(pn).strip(),'issued':pdate(d.get('issued')),'site_apn':(str(d.get('site_apn')).strip() if d.get('site_apn') not in (None,'') else None),
                 'has_contractor':bool(d.get('contractor_name')),'has_value':d.get('job_value') not in (None,''),'has_desc':bool(d.get('description')),'status':d.get('status'),'type':d.get('type')}
            extra={k:v for k,v in d.items() if k not in CANON.values()}
            if extra: rec['extra_cols']=sorted(extra)
            recs.append(rec)
            if rec['issued'] and not rec['issued'].startswith('UNP'): dates.append(rec['issued'])
        nrow+=n
        info['sheets'].append({'name':sname,'rows':n,'header':hdr})
    info['rows']=nrow; info['issued_min']=min(dates) if dates else None; info['issued_max']=max(dates) if dates else None
    files.append(info)
json.dump(files,open(os.path.join(OUT,'files.json'),'w'),indent=1,default=str)
with open(os.path.join(OUT,'records.jsonl'),'w') as f:
    for r in recs: f.write(json.dumps(r,default=str)+'\n')
print(len(files),len(recs))
