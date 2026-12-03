import zipfile,re,html,sys,json
def read(f):
    z=zipfile.ZipFile(f); ss=[]
    if 'xl/sharedStrings.xml' in z.namelist():
        x=z.read('xl/sharedStrings.xml').decode()
        for si in re.findall(r'<si>(.*?)</si>',x,re.S):
            ss.append(html.unescape(''.join(re.findall(r'<t[^>]*>(.*?)</t>',si,re.S))))
    out=[]
    for sh in sorted(n for n in z.namelist() if n.startswith('xl/worksheets/sheet')):
        x=z.read(sh).decode()
        for r in re.findall(r'<row[^>]*>(.*?)</row>',x,re.S):
            row={}
            for attrs,body in re.findall(r'<c ([^>]*?)(?:/>|>(.*?)</c>)',r,re.S):
                ref=re.search(r'r="([A-Z]+)\d+"',attrs).group(1)
                v=re.search(r'<v>(.*?)</v>',body or ''); t=re.search(r't="(\w+)"',attrs)
                val=html.unescape(v.group(1)) if v else (html.unescape(re.sub('<[^>]+>','',body)) if body else '')
                if t and t.group(1)=='s' and v: val=ss[int(v.group(1))]
                row[ref]=val
            out.append(row)
    if not out: return []
    hdr=out[0]; return [{hdr.get(k,k):v for k,v in r.items()} for r in out[1:]]
if __name__=='__main__':
    print(json.dumps(read(sys.argv[1])))
