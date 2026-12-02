"""Minimal stdlib reader of the first worksheet of an .xlsx: yields rows as lists of strings (dates stay serials)."""
import zipfile, re, xml.etree.ElementTree as ET
NS={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
def col(ref):
    n=0
    for ch in re.match(r'[A-Z]+',ref).group(0): n=n*26+ord(ch)-64
    return n-1
def rows(path):
    z=zipfile.ZipFile(path)
    ss=[]
    if 'xl/sharedStrings.xml' in z.namelist():
        for si in ET.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si',NS):
            ss.append(''.join(t.text or '' for t in si.iter('{%s}t'%NS['m'])))
    sheet=sorted(n for n in z.namelist() if n.startswith('xl/worksheets/sheet'))[0]
    for _,el in ET.iterparse(z.open(sheet)):
        if el.tag=='{%s}row'%NS['m']:
            out={}
            for c in el.findall('m:c',NS):
                v=c.find('m:v',NS); t=c.get('t')
                if t=='inlineStr': val=''.join(x.text or '' for x in c.iter('{%s}t'%NS['m']))
                elif v is None: val=''
                elif t=='s': val=ss[int(v.text)]
                else: val=v.text
                out[col(c.get('r'))]=val
            el.clear()
            yield [out.get(i,'') for i in range(max(out)+1)] if out else []
