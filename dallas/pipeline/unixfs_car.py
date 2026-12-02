"""Rebuild UnixFS file DAGs (CIDv1, sha256) for Parquet parts so their CIDs match the tables index,
and write a complete tables CAR: index block(s) from tables.car + every part's blocks."""
import hashlib, sys, base64, json, os

def uv(n):
    o=bytearray()
    while True:
        b=n&0x7f; n>>=7
        if n: o.append(b|0x80)
        else: o.append(b); return bytes(o)
def field(num, wt, payload):
    k=uv((num<<3)|wt)
    return k+(uv(payload) if wt==0 else uv(len(payload))+payload)
def cid(codec, data): return b'\x01'+uv(codec)+b'\x12\x20'+hashlib.sha256(data).digest()
def b32(c): return 'b'+base64.b32encode(c).decode().lower().rstrip('=')

def pbnode(links, unixdata, emptyname=True):
    out=b''
    for c,ts in links:
        l=field(1,2,c)+(field(2,2,b'') if emptyname else b'')+field(3,0,ts)
        out+=field(2,2,l)
    return out+field(1,2,unixdata)
def ufs(filesize, blocksizes, data=None):
    d=field(1,0,2)
    if data is not None: d+=field(2,2,data)
    d+=field(3,0,filesize)
    for b in blocksizes: d+=field(4,0,b)
    return d

def build(path, chunk=262144, width=174, raw=True, emptyname=True, emit=None):
    # leaves: (cid, tsize, filesize)
    nodes=[]
    with open(path,'rb') as f:
        while True:
            c=f.read(chunk)
            if not c: break
            if raw: blk=c; ci=cid(0x55,blk)
            else: blk=pbnode([],ufs(len(c),[],c),emptyname); ci=cid(0x70,blk)
            if emit: emit(ci,blk)
            nodes.append((ci,len(blk),len(c)))
    if len(nodes)==1 and raw: return nodes[0][0]
    while len(nodes)>1 or not nodes[0][0].startswith(b'\x01\x70'):
        nxt=[]
        for i in range(0,len(nodes),width):
            g=nodes[i:i+width]
            fs=sum(x[2] for x in g)
            blk=pbnode([(x[0],x[1]) for x in g],ufs(fs,[x[2] for x in g]),emptyname)
            ci=cid(0x70,blk)
            if emit: emit(ci,blk)
            nxt.append((ci,len(blk)+sum(x[1] for x in g),fs))
        nodes=nxt
    return nodes[0][0]

if __name__=='__main__':
    if sys.argv[1]=='probe':
        p=sys.argv[2]
        for chunk in (262144,1048576):
            for raw in (True,False):
                for en in (True,False):
                    print(chunk,raw,en,b32(build(p,chunk,raw=raw,emptyname=en)))

def read_car(path):
    d=open(path,'rb').read()
    def rv(b,i):
        x=s=0
        while True:
            c=b[i];i+=1;x|=(c&0x7f)<<s;s+=7
            if c<0x80:return x,i
    n,i=rv(d,0); hdr=d[i:i+n]; i+=n; blocks=[]
    while i<len(d):
        l,j=rv(d,i); blk=d[j:j+l]; i=j+l
        k=1; _,k=rv(blk,k); k+=2+32  # version byte, codec varint, sha256 mh
        blocks.append((blk[:k],blk[k:]))
    return hdr,blocks

def make_full(tables_dir, out):
    hdr,iblocks=read_car(os.path.join(tables_dir,'tables.car'))
    root=iblocks[0][0]
    idx=json.loads(iblocks[0][1])
    seen=set(); n=0; total=0
    with open(out,'wb') as f:
        f.write(uv(len(hdr))+hdr)
        def emit(c,blk):
            nonlocal n,total
            if c in seen: return
            seen.add(c); rec=c+blk; f.write(uv(len(rec))+rec); n+=1; total+=len(blk)
        for c,b in iblocks: emit(c,b)
        bad=0; parts=0
        for t,v in sorted(idx['tables'].items()):
            for pi,p in enumerate(v['parts']):
                fp=os.path.join(tables_dir,t,'part-%05d.parquet'%pi)
                if os.path.getsize(fp)!=p['bytes']: print('SIZE MISMATCH',fp); bad+=1; continue
                got=b32(build(fp,emit=emit)); parts+=1
                if got!=p['cid']['/']: print('CID MISMATCH',fp,got,p['cid']['/']); bad+=1
    print(json.dumps({'root':b32(root),'parts':parts,'mismatches':bad,'blocks':n,'bytes':total}))
    return bad

if __name__=='__main__' and sys.argv[1]=='car':
    sys.exit(1 if make_full(sys.argv[2],sys.argv[3]) else 0)
