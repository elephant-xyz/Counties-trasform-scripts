"""China Grove staff and mayor report PDFs: fetch with receipts, find the monthly permit-table images,
and write one image as PNG for OCR.
usage: china_grove.py <subcommand> <args>"""
import subprocess, sys


# ---- fetch: was cg_fetch.sh (the same bash script, run unchanged)
_SH_FETCH = r"""#!/bin/bash
# usage: china_grove.py fetch outdir  (reads lines "id|name|how" on stdin)
out="$1"
while IFS='|' read -r id name how; do
  url="https://05ec3330-f478-43a0-b219-f04eae2f808d.filesusr.com/ugd/80f3e6_${id}.pdf"
  f="$out/$name.pdf"
  ts=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  code=$(curl -sS -A "Mozilla/5.0" -o "$f" -w '%{http_code}' "$url")
  bytes=$(stat -c %s "$f"); sha=$(sha256sum "$f" | cut -d' ' -f1)
  magic=$(head -c 5 "$f")
  jq -n --arg url "$url" --arg ts "$ts" --argjson st "$code" --argjson b "$bytes" --arg sha "$sha" --arg how "$how" \
   '{url:$url,captured_at:$ts,http_status:$st,bytes:$b,sha256:$sha,egress:"gcp-oregon-direct",file_id_found_via:$how}' > "$f.receipt.json"
  echo "$name $code $bytes $magic"
  if [ "$code" != 200 ] || [ "$magic" != "%PDF-" ]; then echo "STOP: non-200 or non-PDF"; exit 1; fi
  sleep 2
done
"""


def cmd_fetch():
    """fetch <outdir>  (reads lines "id|name|how" on stdin): one PDF per line with a receipt; stops on non-200/non-PDF"""
    sys.exit(subprocess.run(["bash", "-c", _SH_FETCH, 'china_grove.py fetch', *sys.argv[1:]]).returncode)


# ---- find: was cg_find.py
def cmd_find():
    import sys, re, os
    from pypdf import PdfReader
    outdir = sys.argv[1]
    def walk(res, out):
        xo = res.get("/XObject") if res else None
        if not xo: return
        xo = xo.get_object()
        for n in xo:
            o = xo[n].get_object()
            st = o.get("/Subtype")
            if st == "/Image":
                out.append((n, o))
            elif st == "/Form":
                walk(o.get("/Resources"), out)
    for f in sys.argv[2:]:
        r = PdfReader(f)
        for i, p in enumerate(r.pages, 1):
            t = p.extract_text() or ""
            m = re.search(r'(\w+)\s+(\d{4})\s+Permits', t)
            if m:
                out = []; walk(p.get("/Resources"), out)
                info = []
                base = os.path.basename(f)[:-4]
                for k, (n, o) in enumerate(out):
                    filt = o.get("/Filter"); w, h = o.get("/Width"), o.get("/Height")
                    info.append((n, str(filt), w, h))
                    if filt == "/DCTDecode" or filt == ["/DCTDecode"]:
                        open(os.path.join(outdir, f"{base}_p{i}_{k}.jpg"), "wb").write(o.get_data() if False else o._data)
                print(base, "page", i, repr(m.group(0)), "of", len(r.pages), info)


# ---- png: was cg_png.py
def cmd_png():
    import sys, os, zlib, struct
    from pypdf import PdfReader
    def png(path, w, h, ctype, rows):
        def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
        raw = b"".join(b"\x00" + r for r in rows)
        open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, ctype, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
    f, pageno, name, out = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
    p = PdfReader(f).pages[pageno - 1]
    o = p["/Resources"]["/XObject"][name].get_object()
    w, h, cs, bpc = o["/Width"], o["/Height"], o.get("/ColorSpace"), o.get("/BitsPerComponent")
    cs = cs.get_object() if hasattr(cs, "get_object") else cs
    d = o.get_data()
    n = len(d) // (w * h)
    print(f, name, w, h, cs if not isinstance(cs, list) else cs[0], bpc, "comps", n, "smask", "/SMask" in o)
    ctype = {1: 0, 3: 2, 4: None}[n]
    if n == 4:  # CMYK -> RGB
        rows = []
        for y in range(h):
            r = bytearray()
            for x in range(w):
                c, m, yy, k = d[(y*w+x)*4:(y*w+x)*4+4]
                r += bytes([255-min(255,c+k), 255-min(255,m+k), 255-min(255,yy+k)])
            rows.append(bytes(r))
        ctype = 2
    else:
        rows = [d[y*w*n:(y+1)*w*n] for y in range(h)]
    png(out, w, h, ctype, rows)


COMMANDS = {
    'fetch': cmd_fetch,
    'find': cmd_find,
    'png': cmd_png,
}
HELP = {
    'fetch': 'fetch <outdir>  (reads lines "id|name|how" on stdin): one PDF per line with a receipt; stops on non-200/non-PDF',
    'find': "find <outdir> <pdf>...: pages titled '<Month> <Year> Permits' and their JPEG images",
    'png': 'png <pdf> <page> <xobject name> <out.png>: one page image as PNG (CMYK to RGB)',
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
