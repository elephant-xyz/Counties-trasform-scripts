# Salvage the complete page images of a scanned PDF whose Internet Archive capture was cut at 1 MiB by the crawler.
# Copies every complete image XObject (dictionary + stream bytes, untouched) into a new PDF, one image per page, in
# file order, so the OCR step can read the pages that did arrive. Writes nothing for an image cut mid-stream.
# Usage: python3 -I salvage-truncated-pdf.py <in.pdf> <out.pdf>
import re, sys
b = open(sys.argv[1], 'rb').read()
objs = {}
for m in re.finditer(rb'(\d+)\s+0\s+obj', b):
    objs[int(m.group(1))] = m.end()
def resolve(num):
    s = objs.get(num)
    if s is None: return None
    e = b.find(b'endobj', s)
    return None if e < 0 else b[s:e].strip()
imgs = []
for num, s in sorted(objs.items(), key=lambda x: x[1]):
    si = b.find(b'stream', s)
    if si < 0 or si - s > 4000 or not re.search(rb'/Subtype\s*/Image', b[s:si]): continue
    d = b[s:si].strip()
    if d.startswith(b'<<'): d = d[2:]
    if d.endswith(b'>>'): d = d[:-2]
    p = si + 6
    if b[p:p + 2] == b'\r\n': p += 2
    elif b[p:p + 1] in (b'\n', b'\r'): p += 1
    lm = re.search(rb'/Length\s+(\d+)(\s+0\s+R)?', d)
    if not lm: continue
    n = int(lm.group(1))
    if lm.group(2):
        r = resolve(n); n = int(r) if r and r.isdigit() else None
    if n is None or p + n > len(b) or b.find(b'endstream', p + n, p + n + 20) < 0: continue  # cut mid-stream
    d = re.sub(rb'/Length\s+\d+(\s+0\s+R)?', b'', d)
    for rm in re.finditer(rb'/DecodeParms\s+(\d+)\s+0\s+R', d):  # inline an indirect DecodeParms
        r = resolve(int(rm.group(1)))
        if r is None: break
        d = d.replace(rm.group(0), b'/DecodeParms ' + r)
    if re.search(rb'\d+\s+0\s+R', d): continue
    w = int(re.search(rb'/Width\s+(\d+)', d).group(1)); h = int(re.search(rb'/Height\s+(\d+)', d).group(1))
    imgs.append((d, b[p:p + n], w, h))
out = [b'%PDF-1.4\n']; offs = []
def obj(body):
    offs.append(sum(len(x) for x in out)); out.append(f'{len(offs)} 0 obj\n'.encode() + body + b'\nendobj\n')
npg = len(imgs); kids = ' '.join(f'{3 + 3 * i} 0 R' for i in range(npg))
obj(b'<< /Type /Catalog /Pages 2 0 R >>')
obj(f'<< /Type /Pages /Count {npg} /Kids [{kids}] >>'.encode())
for i, (d, data, w, h) in enumerate(imgs):
    pw, ph = 612, round(612 * h / w)
    c = f'q {pw} 0 0 {ph} 0 0 cm /Im0 Do Q'.encode()
    obj(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {pw} {ph}] /Resources << /XObject << /Im0 {4 + 3 * i} 0 R >> >> /Contents {5 + 3 * i} 0 R >>'.encode())
    obj(b'<<' + d + f' /Length {len(data)} >>\nstream\n'.encode() + data + b'\nendstream')
    obj(f'<< /Length {len(c)} >>\nstream\n'.encode() + c + b'\nendstream')
x = sum(len(o) for o in out)
out.append(f'xref\n0 {len(offs) + 1}\n0000000000 65535 f \n'.encode() + b''.join(f'{o:010d} 00000 n \n'.encode() for o in offs))
out.append(f'trailer\n<< /Size {len(offs) + 1} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n'.encode())
open(sys.argv[2], 'wb').write(b''.join(out))
print(sys.argv[1].split('/')[-1], 'pages', npg)
