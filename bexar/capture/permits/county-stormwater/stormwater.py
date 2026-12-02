"""Bexar County stormwater (SWQ) permits: select lot/residence-level permits, then point-in-parcel lookups.
usage: stormwater.py <subcommand> <args>"""
import sys


# ---- select: was swq-select.py
def cmd_select():
    # Select lot/residence-level SWQ permits. Usage: stormwater.py select all.json out.json
    import json,re,sys,collections
    F=json.load(open(sys.argv[1]))
    EXC=re.compile(r'\blots\b|\d+\s*lots|amenity|parking lot|model home|home (bldg|building)|home depot|\bunit\b(?!.*\blot\s*\d)|lot\s*\w+\s*(&|and|,)\s*\w|\d\s*&\s*\d+\s+[a-z]|&\s*\d{3,}',re.I)
    RES=re.compile(r'\bresidence\b|residential (home|construction)|\bhome\b|\bhouse\b',re.I)
    LOT=re.compile(r'\blot\s*[-_#]?\s*[a-z]?\d+',re.I)
    ADDR=re.compile(r'^\s*\d{2,6}\s+[A-Za-z]')
    out=[];why=collections.Counter()
    for f in F:
      a=f['attributes'];n=(a['PROJECT_NAME'] or '').replace('\r',' ').replace('\n',' ').strip()
      g=f.get('geometry')
      kind=None
      if RES.search(n): kind='residence'
      elif LOT.search(n): kind='lot'
      elif ADDR.match(n): kind='address'
      if not kind: continue
      if EXC.search(n): why['excluded_'+kind]+=1; continue
      if not g or g.get('x') in (None,'NaN'): why['nogeom']+=1; continue
      out.append(dict(permit_number=a['PERMIT_NUMBER'],status=a['PERMIT_STATUS'],issued_ms=a['ISSUED_DATE'],project_name=n,plat_id=a['PLAT_ID'],city=a['CITY'],kind=kind,objectid=a['OBJECTID'],lon=g['x'],lat=g['y']))
      why['kept_'+kind]+=1
    json.dump(out,open(sys.argv[2],'w'),indent=0)
    print(dict(why),len(out))
    c=collections.Counter((round(r['lon'],5),round(r['lat'],5)) for r in out); print('dup points',[(k,v) for k,v in c.items() if v>1][:10])


# ---- pip: was swq-pip.py
def cmd_pip():
    # Point-in-parcel lookup on maps.bexar.org Parcels, 1 worker, spaced. Usage: stormwater.py pip cand.json pip.jsonl
    import json,sys,time,urllib.request,urllib.parse,os
    U='https://maps.bexar.org/arcgis/rest/services/Parcels/MapServer/0/query'
    done=set()
    if os.path.exists(sys.argv[2]): done={json.loads(l)['objectid'] for l in open(sys.argv[2])}
    out=open(sys.argv[2],'a')
    for r in json.load(open(sys.argv[1])):
      if r['objectid'] in done: continue
      q=dict(f='json',geometry=json.dumps({'x':r['lon'],'y':r['lat'],'spatialReference':{'wkid':4326}}),geometryType='esriGeometryPoint',inSR='4326',spatialRel='esriSpatialRelIntersects',outFields='PropID,Situs,State_cd,PropUse,LglDesc,Acres,ImprVal,YrBlt,IS_UDI,Owner',returnGeometry='false')
      req=urllib.request.Request(U+'?'+urllib.parse.urlencode(q),headers={'User-Agent':'Mozilla/5.0'})
      try:
        with urllib.request.urlopen(req,timeout=20) as h: code=h.status; d=json.load(h)
      except urllib.error.HTTPError as e:
        print('STOP http',e.code,r['objectid']); sys.exit(1)
      if 'error' in d: print('ERR',d['error']); sys.exit(1)
      out.write(json.dumps({'objectid':r['objectid'],'parcels':[f['attributes'] for f in d['features']]})+'\n'); out.flush()
      time.sleep(1.5)
    print('done')


COMMANDS = {
    'select': cmd_select,
    'pip': cmd_pip,
}
HELP = {
    'select': 'select <all.json> <out.json>: lot/residence-level SWQ permits',
    'pip': 'pip <cand.json> <pip.jsonl>: point-in-parcel on maps.bexar.org Parcels, 1 worker, resumable',
}


def _call(name, *args):
    """Run subcommand <name> in this process with <args> as its command line."""
    saved = sys.argv
    sys.argv = [f"{saved[0]} {name}", *map(str, args)]
    try:
        COMMANDS[name]()
    finally:
        sys.argv = saved


def main():
    """Run one subcommand with the arguments the separate script took: <this file> <subcommand> <args...>."""
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip() + "\n\nsubcommands:", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        for n, f in COMMANDS.items():
            d = (HELP.get(n) or f.__doc__ or "").strip().splitlines()
            print(f"  {n:22s} {d[0] if d else ''}", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        sys.exit(0 if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help") else 2)
    name = sys.argv.pop(1)
    sys.argv[0] = f"{sys.argv[0]} {name}"
    COMMANDS[name]()


if __name__ == "__main__":
    main()
