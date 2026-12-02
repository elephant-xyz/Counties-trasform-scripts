import sys, zipfile, io, collections, json
z=zipfile.ZipFile(sys.argv[1]); C=collections.Counter
cols=sys.argv[2].split(','); cnt={c:C() for c in cols}; n=0; ids=C()
for name in z.namelist():
    if not name.endswith('.txt'): continue
    head=None
    for line in io.TextIOWrapper(z.open(name),encoding='latin1'):
        v=line.rstrip('\r\n').split('|')
        if head is None: head=v; continue
        n+=1
        if len(v)!=len(head): cnt.setdefault('_bad',C())[len(v)]+=1; continue
        r=dict(zip(head,v)); ids[r[head[0]]]+=1
        for c in cols: cnt[c][r[c]]+=1
print(json.dumps({'rows':n,'distinct':len(ids),'multi':sum(1 for k,v in ids.items() if v>1),**{k:v.most_common(40) for k,v in cnt.items()}}))
