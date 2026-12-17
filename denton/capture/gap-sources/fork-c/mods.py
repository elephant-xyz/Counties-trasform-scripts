import re,html,sys
for f in sys.argv[1:]:
    t=open(f,errors='replace').read()
    s=set()
    for m in re.finditer(r'(AMID=\d+|ADID=\d+|catID=\d+|/AgendaCenter/[A-Za-z]+/[^"\']{0,60})[^>]*>(.{0,100}?)<',t,re.S):
        s.add((m.group(1)+' | '+html.unescape(re.sub('<[^>]+>','',m.group(2))).strip())[:150])
    print('##',f,len(s))
    for x in sorted(s)[:50]: print('  ',x)
