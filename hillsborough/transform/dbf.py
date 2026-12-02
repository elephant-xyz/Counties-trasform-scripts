import struct
def read_dbf(path):
    f=open(path,'rb'); h=f.read(32)
    n,hl,rl=struct.unpack('<IHH',h[4:12])
    fields=[]
    while True:
        b=f.read(32)
        if b[0]==0x0D: break
        fields.append((b[:11].split(b'\0')[0].decode(),chr(b[11]),b[16]))
    f.seek(hl)
    for _ in range(n):
        r=f.read(rl)
        if not r or r[0:1]==b'\x1a': break
        if r[0:1]==b'*': continue
        o={};p=1
        for name,t,ln in fields:
            v=r[p:p+ln].decode('latin-1').strip();p+=ln
            o[name]=v
        yield o
def header(path):
    f=open(path,'rb'); h=f.read(32); n,hl,rl=struct.unpack('<IHH',h[4:12]); fs=[]
    while True:
        b=f.read(32)
        if b[0]==0x0D: break
        fs.append((b[:11].split(b'\0')[0].decode(),chr(b[11]),b[16]))
    return n,fs
