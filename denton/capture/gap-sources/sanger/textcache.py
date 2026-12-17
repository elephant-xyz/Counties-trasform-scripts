"""pypdf text per report -> text-cache/<file>.txt (pages separated by '@@PAGE n'). docx via zip/xml. Run with venv python -I."""
import os, re, sys, zipfile
HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw", "reports"); OUT = os.path.join(HERE, "text-cache")
import pypdf
for fn in sorted(os.listdir(RAW)):
    p = os.path.join(RAW, fn); o = os.path.join(OUT, fn + ".txt")
    if fn == "manifest.jsonl" or os.path.exists(o):
        continue
    if fn.endswith(".docx"):
        x = zipfile.ZipFile(p).read("word/document.xml").decode("utf-8")
        rows = []
        for tr in re.findall(r"<w:tr[ >].*?</w:tr>", x, re.S):
            cells = [re.sub(r"<[^>]+>", "", "".join(re.findall(r"<w:t[^>]*>[^<]*</w:t>", tc))) for tc in re.findall(r"<w:tc>.*?</w:tc>", tr, re.S)]
            rows.append(" \t".join(c.strip() for c in cells))
        paras = [re.sub(r"<[^>]+>", "", "".join(re.findall(r"<w:t[^>]*>[^<]*</w:t>", pp))) for pp in re.findall(r"<w:p[ >].*?</w:p>", re.sub(r"<w:tbl>.*?</w:tbl>", "", x, flags=re.S), re.S)]
        t = "@@PAGE 1\n" + "\n".join(rows) + "\n" + "\n".join(paras)
    else:
        t = "\n".join("@@PAGE %d\n" % (i + 1) + (pg.extract_text() or "") for i, pg in enumerate(pypdf.PdfReader(p).pages))
    open(o, "w").write(t)
