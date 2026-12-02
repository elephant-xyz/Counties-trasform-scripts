# usage: rrc_dp_query.py fields.txt county start end -> urlencoded POST body (all form defaults + overrides)
import sys,urllib.parse
f,c,s,e=sys.argv[1:5]; d=[]
for l in open(f):
    n,t,v=l.rstrip("\n").split("\t")
    if n=="resetButton": continue
    v={"countyNames":c,"approvedStart":s,"approvedEnd":e}.get(n,v)
    d.append((n,v))
print(urllib.parse.urlencode(d))
