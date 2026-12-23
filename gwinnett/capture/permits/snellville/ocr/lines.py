# print OCR ndjson as text lines (group by y), for inspection. usage: python3 -I lines.py file.ndjson [page]
import json,sys
rows=[json.loads(l) for l in open(sys.argv[1])]
pg=int(sys.argv[2]) if len(sys.argv)>2 else None
for p in sorted({r['page'] for r in rows}):
  if pg and p!=pg: continue
  pr=sorted([r for r in rows if r['page']==p], key=lambda r:r['y']+r['h']/2)
  lines=[];
  for r in pr:
    c=r['y']+r['h']/2
    if lines and abs(lines[-1][0]-c)<0.006: lines[-1][1].append(r)
    else: lines.append([c,[r]])
  for c,l in lines: print(f'p{p} {c:.3f} '+' | '.join(x['text'] for x in sorted(l,key=lambda r:r['x'])))
