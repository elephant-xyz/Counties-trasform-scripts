"""pdfscan.py <pdf>... : per PDF, pages mentioning permit + a sample line. Run with snapshots/.venv python -I."""
import sys, re
from pypdf import PdfReader
for f in sys.argv[1:]:
    try:
        r = PdfReader(f)
    except Exception as e:
        print("##", f, "ERR", e); continue
    hits = []
    for i, p in enumerate(r.pages):
        try: t = p.extract_text() or ""
        except Exception: t = ""
        n = len(re.findall(r"permit", t, re.I))
        addr = len(re.findall(r"\b\d{2,5} [A-Z][A-Za-z]+ (?:St|Dr|Ln|Rd|Ct|Cir|Way|Trl|Blvd|Ave|Pkwy|Pl)\b", t))
        if n >= 3 or (n and addr >= 5):
            hits.append((i + 1, n, addr, " ".join(t.split())[:160]))
    print("##", f, "pages", len(r.pages), "hits", len(hits))
    for h in hits[:6]: print("   p%d permit=%d addr=%d | %s" % h)
