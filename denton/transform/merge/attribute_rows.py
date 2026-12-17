#!/usr/bin/env python3
"""Per-row issuer attribution for DCAD permits with district or blank issuer codes.

Re-runs the exact rules of ../cityview-carrollton/attribute_issuers.py (imported, not copied:
sig / lettered / cover2 / is_named / DATE_RX / issuer_key) and writes one line per ATTRIBUTED row,
so the merge can give those 2,868 rows an issuer. Every other district/blank row stays issuer-unknown.
Fails closed: exits 1 unless the per-authority totals equal ../cityview-carrollton/issuer-attribution.json.

Usage: python3 -I attribute_rows.py <dcad-permits.jsonl> <unit-names.json> <nightly.csv> <out.jsonl>
Rule name: ISSUER-ATTR v1.1 (= attribute_issuers.py 2026-11-30: TARGET adds issuer code "I"; v1 = 2026-11-28)
"""
import collections, csv, importlib.util, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "..", "cityview-carrollton", "attribute_issuers.py")
REF = os.path.join(HERE, "..", "cityview-carrollton", "issuer-attribution.json")
spec = importlib.util.spec_from_file_location("attr", SRC)
A = importlib.util.module_from_spec(spec); spec.loader.exec_module(A)


def main():
    jsonl, units_p, nightly_p, out_p = sys.argv[1:5]
    units = json.load(open(units_p))
    loc = {}
    with open(nightly_p, encoding="utf-8", errors="replace") as f:
        for r in csv.DictReader(f):
            loc[r["pid"]] = (r["cityTaxingUnitCode"] or "", r["situsCity"] or "", r["taxingUnits"] or "")
    sig_use = collections.defaultdict(collections.Counter); sig_years = collections.defaultdict(list)
    target_rows = []; target_sig = collections.defaultdict(collections.Counter)
    sig_wunit = collections.defaultdict(collections.Counter); sig_total_loc = collections.Counter()
    for line in open(jsonl):
        r = json.loads(line); i = A.issuer_key(r); s = A.sig(r.get("permitNumber")); y = (r.get("issueDate") or "")[:4]
        L0 = loc.get(str(r["pID"]))
        if L0 and s != "NULL":
            sig_total_loc[s] += 1
            sig_wunit[s][frozenset(u for u in L0[2].split(",") if u.startswith("W"))] += 1
        if i in A.TARGET:
            target_rows.append((i, {"pID": r["pID"], "buildingPermitID": r.get("buildingPermitID"),
                                    "permitNumber": r.get("permitNumber"), "issueDate": r.get("issueDate")}, s, y))
            target_sig[i][s] += 1
        elif A.is_named(i) and i not in ("GD01HD",):
            sig_use[s][i] += 1
            if y.isdigit(): sig_years[(s, i)].append(int(y))

    def owner_of(s):
        if s == "NULL" or not A.lettered(s): return None
        c = sig_use.get(s)
        if not c: return None
        n, top = c.most_common(1)[0]
        return n if top >= 20 and top / sum(c.values()) >= 0.9 else None

    got = collections.defaultdict(collections.Counter); n = 0
    with open(out_p + ".tmp", "w") as out:
        for i, r, s, y in target_rows:
            pn = r["permitNumber"]; L = loc.get(str(r["pID"])); city = L[0] if L else None
            if pn is None or str(pn).strip() == "" or A.DATE_RX.match(str(pn).strip()) or L is None: continue
            owner = owner_of(s)
            if owner is not None and owner.startswith("G01") and sig_wunit[s]:
                wu, wn = A.cover2(sig_wunit[s])
                if sig_total_loc[s] >= 20 and wn / sig_total_loc[s] >= 0.9: continue
            if owner is not None and sig_use[s][owner] < target_sig[i][s]: continue
            if owner is None: continue
            yrs = sig_years.get((s, owner), [])
            year_ok = y.isdigit() and yrs and (min(yrs) - 1) <= int(y) <= (max(yrs) + 1)
            loc_ok = (owner.startswith("C") and owner == city) or (owner.startswith("G01") and city == "")
            if not (loc_ok and year_ok): continue
            name = units.get(owner) or ("DENTON COUNTY (" + owner + ")" if owner.startswith("G01") else owner)
            got[i][f"{owner} {name}"] += 1; n += 1
            out.write(json.dumps({**r, "issuer_raw": None if i == "BLANK" else i, "authority": owner,
                                  "signature": s, "parcel_city_unit": city or "unincorporated",
                                  "rule": "ISSUER-ATTR v1.1"}) + "\n")
    ref = json.load(open(REF))
    bad = {k: (dict(got[k]), v["attributed"]) for k, v in ref.items() if dict(got[k]) != v["attributed"]}
    if bad:
        print("MISMATCH vs issuer-attribution.json:", json.dumps(bad)[:2000], file=sys.stderr); sys.exit(1)
    os.replace(out_p + ".tmp", out_p)
    print(json.dumps({"attributed_rows": n, "matches_reference": True}))


if __name__ == "__main__":
    main()
