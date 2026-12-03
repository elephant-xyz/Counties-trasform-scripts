import json,sys,glob,re,collections
for city in sys.argv[1:]:
    ev=[]
    for f in sorted(glob.glob('../%s/raw-v2/cc_events_*.json'%city)):
        ev+=json.load(open(f))['value']
    names=collections.Counter(); hits=[]
    for e in ev:
        for pf in e.get('publishedFiles') or []:
            n=pf.get('name') or ''
            if re.search(r'permit|building|inspect|development report|monthly report|department report|staff report',n,re.I):
                hits.append((e['startDateTime'][:10],e['eventName'][:40],n,pf.get('fileId'),pf.get('type')))
        names[e['eventName'][:50]]+=1
    print('##',city,len(ev),ev[0]['startDateTime'][:10] if ev else '',ev[-1]['startDateTime'][:10] if ev else '')
    print('  top events',names.most_common(6))
    print('  file keys', list((ev[0].get('publishedFiles') or [{}])[0].keys()) if ev else '')
    for h in hits[:25]: print('  ',h)
    print('  hits',len(hits))
