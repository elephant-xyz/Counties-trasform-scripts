import re,html,sys
t=open(sys.argv[1],errors='replace').read()
t=re.sub(r'(?s)<script.*?</script>|<style.*?</style>','',t)
for m in re.finditer(r'href="([^"]+)"',t):
  if re.search(sys.argv[2] if len(sys.argv)>2 else r'pdf|xls|doc|report|activ',m.group(1),re.I): print('LINK',m.group(1))
s=re.sub(r'<[^>]+>',' ',t); s=re.sub(r'\s+',' ',html.unescape(s)); print(s[:int(sys.argv[3]) if len(sys.argv)>3 else 4000])
