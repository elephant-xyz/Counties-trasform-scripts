"""Match County Clerk deed-index search results to DCAD accounts.

A deed is accepted for an account only when all hold:
  - docTypeCode is a conveyance (DEEDS);
  - a grantee equals the DCAD owner (surname + first given-name token, order-free);
  - one legal on the deed has the same lot AND block as the DCAD legal
    (DCAD 'BLK 7/3855 LT 6' -> block 7, lot 6), and the subdivision shares its first
    significant token (clerk abbreviates: 'PLESNT MNR' vs 'PLEASANT MANOR' -> prefix test).
The latest accepted deed's recorded date is the ownership transfer date.
Usage: clerk_match.py <rows.json|parquet query> <search_out.jsonl> <matches.jsonl>
"""
import json, re, sys

DEEDS = {"DE", "WD", "TR DEED", "SHERIFF DEED", "FD", "RWD", "QCD", "QC", "TD", "GD", "SD", "SW",
         "WDX", "CNTBL DEED", "EXTRS DEED", "ADMRS DEED", "EXCH DEED", "GDNS DEED", "TXD"}
STOP = {"EST", "OF", "ESTATE", "THE", "JR", "SR", "II", "III", "ETAL", "ET", "AL", "LIFE", "&", "AND",
        "DR", "MRS", "MR", "TR", "TRUSTEE", "TRUST", "REV", "LIVING", "FAMILY"}
SUBSTOP = {"ADDN", "ADD", "ADDITION", "THE", "OF", "REV", "REPLAT", "INST", "UNIT", "NO", "SEC", "PH", "PHASE", "1ST", "2ND", "3RD", "4TH", "5TH"}


def clean(s):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>|[^A-Z0-9 ]", " ", (s or "").upper())).strip()


def name_tokens(s):
    return [t for t in clean(s).split() if t not in STOP and len(t) > 1]


def owner_key(owner):
    toks = name_tokens(owner)
    return set(toks[:2]) if len(toks) >= 2 else set(toks)


def norm_lb(v):
    v = clean(v).lstrip("0") or "0"
    return v


def dcad_lot_block(legal_lines):
    text = " ".join(clean(x) for x in legal_lines if x)
    blk = re.search(r"\bBLK\s+([A-Z0-9]+)", text)
    lot = re.search(r"\b(?:LOT|LT|LTS|LOTS)\s+([A-Z0-9]+)", text)
    return (norm_lb(blk.group(1)) if blk else None, norm_lb(lot.group(1)) if lot else None)


def sub_ok(dcad_sub, clerk_sub):
    a = [t for t in clean(dcad_sub).split() if t not in SUBSTOP]
    b = [t for t in clean(clerk_sub).split() if t not in SUBSTOP]
    if not a or not b:
        return False
    x, y = a[0], b[0]
    if x[0] != y[0]:
        return False
    # clerk abbreviates by dropping letters ('GLNBK' for 'GLENBROOK', 'RICH' for 'RICHARDSON'):
    # accept when the shorter word is an in-order subsequence of the longer one (min 3 letters).
    short, long_ = (x, y) if len(x) <= len(y) else (y, x)
    if len(short) < 3:
        return short == long_
    it = iter(long_)
    return all(ch in it for ch in short)


def match(acct, owner, sub, legal_lines, docs):
    ok = owner_key(owner)
    blk, lot = dcad_lot_block(legal_lines)
    if not ok or lot is None:
        return None, "no-owner-or-lot"
    best = None
    for d in docs:
        if d["docTypeCode"] not in DEEDS:
            continue
        if not any(ok <= set(name_tokens(g)) for g in d.get("grantee") or [] if g):
            continue
        if not any(norm_lb(l.get("lot")) == lot and (blk is None or norm_lb(l.get("block")) == blk)
                   and sub_ok(sub, l.get("sub")) for l in d.get("legals") or []):
            continue
        m, dd, yy = d["recordedDate"].split("/")
        iso = f"{yy}-{int(m):02d}-{int(dd):02d}"
        if best is None or iso > best["date"]:
            best = {"acct": acct, "date": iso, "docId": d["docId"], "instrumentNumber": d["instrumentNumber"],
                    "docTypeCode": d["docTypeCode"]}
    return best, ("matched" if best else "no-match")


if __name__ == "__main__":
    rows = {r[0]: r for r in json.load(open(sys.argv[1]))}
    stats = {}
    with open(sys.argv[3], "w") as out:
        for line in open(sys.argv[2]):
            o = json.loads(line)
            r = rows[o["key"]]
            best, why = match(r[0], r[2], r[3], r[4:6], o["docs"])
            stats[why] = stats.get(why, 0) + 1
            if best:
                out.write(json.dumps(best) + "\n")
    print(stats)
