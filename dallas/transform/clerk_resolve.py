"""Resolve an ownership-transfer date for every Dallas gap account (no dated sale published).

Sources, in priority order (first hit wins):
  1. clerk-ref   County Clerk index doc found by the deed reference printed in DCAD's own
                 legal text (INT instrument no. or VOL/PG); deed doc type; lot must agree
                 when both sides carry one. Date = clerk recorded date.
  2. dcad-2027   DCAD 2027 preliminary roll DEED_TXFR_DATE (valid, <= snapshot).
  3. clerk-name  Clerk owner-name search, strict match (clerk_match.match): deed type,
                 grantee = DCAD owner, same lot+block+subdivision. Latest such deed.
  4. dcad-dd     Deed date 'DD mmddyyyy' printed in DCAD legal text (no clerk hit).
Output: work/clerk/resolved.jsonl  {acct, date, source, docId?, instrumentNumber?, docTypeCode?}
"""
import json, os, re, sys
import duckdb
sys.path.insert(0, os.path.dirname(__file__))
import clerk_match as M

WD = os.environ["DALLAS_WORKDIR"]
SNAP = "2026-12-01"
rows = {r[0]: r for r in json.load(open(f"{WD}/work/clerk/gap_rows.json"))}  # acct,type,owner,L1..L5


def iso(us):
    m, d, y = us.split("/")
    return f"{y}-{int(m):02d}-{int(d):02d}"


def jl(p):
    return [json.loads(l) for l in open(p)] if os.path.exists(p) else []


res, stats = {}, {}


def put(acct, rec):
    if acct in res or not ("1800-01-01" <= rec["date"] <= SNAP):
        return
    res[acct] = {"acct": acct, **rec}
    stats[rec["source"]] = stats.get(rec["source"], 0) + 1


# 1. clerk-ref
refs = {q["key"]: q["ref"] for q in jl(f"{WD}/work/clerk/ref_q.jsonl")}
for o in jl(f"{WD}/work/clerk/ref_out.jsonl"):
    r = rows[o["key"]]
    blk, lot = M.dcad_lot_block(r[4:8])
    kind, val = refs[o["key"]]
    for d in o["docs"]:
        if d["docTypeCode"] not in M.DEEDS:
            continue
        if kind == "inst" and d["instrumentNumber"] != val:
            continue
        lots = [M.norm_lb(l.get("lot")) for l in d.get("legals") or [] if l.get("lot")]
        if lot and lots and lot not in lots:
            continue
        put(o["key"], {"date": iso(d["recordedDate"]), "source": "clerk-ref", "docId": d["docId"],
                       "instrumentNumber": d["instrumentNumber"], "docTypeCode": d["docTypeCode"]})
        break

# 2. dcad-2027
c = duckdb.connect()
for acct, d in c.execute(f"""select ACCOUNT_NUM, cast(try_strptime(DEED_TXFR_DATE,'%m/%d/%Y')::date as varchar)
        from '{WD}/work/dcad/info_2027cur.parquet' where try_strptime(DEED_TXFR_DATE,'%m/%d/%Y') is not null""").fetchall():
    if acct in rows:
        put(acct, {"date": d, "source": "dcad-2027"})

# 3. clerk-name
for o in jl(f"{WD}/work/clerk/name_out.jsonl"):
    r = rows[o["key"]]
    best, _ = M.match(r[0], r[2], r[3], r[4:8], o["docs"])
    if best:
        put(o["key"], {"date": best["date"], "source": "clerk-name", "docId": best["docId"],
                       "instrumentNumber": best["instrumentNumber"], "docTypeCode": best["docTypeCode"]})

# 4. dcad-dd
for acct, r in rows.items():
    m = re.search(r"\bDO?D ?(\d{8}|\d{6})\b", " ".join(x for x in r[3:8] if x))
    if not m:
        continue
    s = m.group(1)
    mm, dd, yy = s[:2], s[2:4], s[4:]
    if len(yy) == 2:
        yy = ("19" if int(yy) > 26 else "20") + yy
    try:
        import datetime
        put(acct, {"date": datetime.date(int(yy), int(mm), int(dd)).isoformat(), "source": "dcad-dd"})
    except ValueError:
        pass

with open(f"{WD}/work/clerk/resolved.jsonl", "w") as f:
    for v in res.values():
        f.write(json.dumps(v) + "\n")
types = {}
for a, r in rows.items():
    k = (r[1], a in res)
    types[k] = types.get(k, 0) + 1
print("resolved", len(res), "of", len(rows), stats)
print(sorted(types.items(), key=lambda x: -x[1])[:16])
