#!/usr/bin/env python3
"""Attribute DCAD permits whose issuer code is not a named city/county unit
(W14, W39, W09, W16, W18, W17, PV, DCAD, blank) to a real permit authority.

Evidence rules (fail closed, no guessing):
  1. Permit-number signature: leading letters kept literally, the rest reduced to
     9 (digit) / A (letter). e.g. "BLDSF-21-0381" -> "BLDSF|-99-9999".
  2. A signature is DISTINCTIVE for a named issuer N when, across all permits whose
     issuer is a named unit (C*, G01*), N holds >= 90% of that signature's uses and
     >= 20 uses, AND the signature is not purely numeric / date-shaped.
  3. Location: the parcel's current city taxing unit from the DCAD nightly
     appraisal export (cityTaxingUnitCode). Blank = unincorporated.
  4. ATTRIBUTED only when the distinctive owner N agrees with location:
       N is a city C-code and N == parcel city unit, or
       N is a Denton County G01* sub-issuer and the parcel is unincorporated.
     District check: a G01* format whose uses (any issuer) are >= 90% on parcels of
     one W-district is that district's program numbering, not a county-wide format
     (e.g. BP-/HR-/SP- on Lantana W21/W13 parcels; up to 2 districts combined) -> unresolved.
     Year check: the permit's issue year must fall inside N's own year range for
     that signature (+-1 year). Ownership check: N's own uses of the signature must be
     >= the target issuer group's uses of it (otherwise the format is native to the
     unnamed group, e.g. Lantana's BP-YY-NNNN, and N's few uses are the same program).
  5. Everything else stays UNRESOLVED, split by reason:
       date_placeholder   permit number is a calendar date (equal to or near issue date)
       null_number        no permit number
       non_distinctive    numeric-only / shared format
       format_location_conflict  distinctive owner disagrees with parcel location
       no_named_match     a lettered format never used by a named issuer
       no_parcel          pID not in the nightly export
Location alone is reported as context, never as an attribution.

Usage: python3 -I attribute_issuers.py <permits.jsonl> <unit-names.json> <nightly.csv> <out.json>
"""
import collections
import csv
import json
import re
import sys

TARGET = ["W14", "W39", "W09", "W16", "W18", "W17", "PV", "DCAD", "BLANK", "I"]  # ISSUER-ATTR v1.1 (2026-11-30): + "I"
DATE_RX = re.compile(
    r"^\[?(\d{1,2})[-/](\d{1,2})[-/](\d{2}|\d{4})\]?$|^(\d{4})-(\d{2})-(\d{2})$|^\[?\d{4}-\d{4}\]?$"
)


def issuer_key(r):
    i = r.get("issuer")
    return "BLANK" if i is None or str(i).strip() == "" else str(i)


def sig(p):
    if p is None:
        return "NULL"
    m = re.match(r"^([A-Za-z ]*)", p)
    pre = m.group(1).upper()
    rest = p[len(m.group(1)):]
    rest = re.sub(r"[A-Za-z]", "A", rest)
    rest = re.sub(r"\d", "9", rest)
    return pre + "|" + rest


def lettered(s):
    return bool(re.search(r"[A-Z]", s.replace("|", "")))


def cover2(counter):
    """Greedy: the <= 2 W-district codes whose parcels hold the most uses of a signature."""
    single = collections.Counter()
    for ws, n in counter.items():
        for w in ws:
            single[w] += n
    if not single:
        return "", 0
    a = single.most_common(1)[0][0]
    rest = collections.Counter()
    for ws, n in counter.items():
        if a not in ws:
            for w in ws:
                rest[w] += n
    b = rest.most_common(1)[0][0] if rest else None
    n = sum(c for ws, c in counter.items() if a in ws or (b and b in ws))
    return "+".join(x for x in (a, b) if x), n


def is_named(i):
    return i.startswith("C") or i.startswith("G01")


def main():
    jsonl, units_p, nightly_p, out_p = sys.argv[1:5]
    units = json.load(open(units_p))
    loc = {}
    with open(nightly_p, encoding="utf-8", errors="replace") as f:
        for r in csv.DictReader(f):
            loc[r["pid"]] = (r["cityTaxingUnitCode"] or "", r["situsCity"] or "", r["taxingUnits"] or "")

    sig_use = collections.defaultdict(collections.Counter)
    sig_years = collections.defaultdict(list)
    target_rows = []
    target_sig = collections.defaultdict(collections.Counter)
    sig_wunit = collections.defaultdict(collections.Counter)  # signature -> W-district of the parcel (all issuers)
    sig_total_loc = collections.Counter()
    for line in open(jsonl):
        r = json.loads(line)
        i = issuer_key(r)
        s = sig(r.get("permitNumber"))
        y = (r.get("issueDate") or "")[:4]
        L0 = loc.get(str(r["pID"]))
        if L0 and s != "NULL":
            sig_total_loc[s] += 1
            sig_wunit[s][frozenset(u for u in L0[2].split(",") if u.startswith("W"))] += 1
        if i in TARGET:
            target_rows.append((i, r, s, y))
            target_sig[i][s] += 1
        elif is_named(i) and i not in ("GD01HD",):
            sig_use[s][i] += 1
            if y.isdigit():
                sig_years[(s, i)].append(int(y))

    def distinctive_owner(s):
        if s == "NULL" or not lettered(s):
            return None
        c = sig_use.get(s)
        if not c:
            return None
        n, top = c.most_common(1)[0]
        if top >= 20 and top / sum(c.values()) >= 0.9:
            return n
        return None

    result = {k: {"total": 0, "attributed": collections.Counter(), "unresolved": collections.Counter(),
                  "location_context": collections.Counter(),
                  "candidate": collections.Counter(), "native_detail": collections.Counter(), "evidence": collections.defaultdict(list)}
              for k in TARGET}
    for i, r, s, y in target_rows:
        R = result[i]
        R["total"] += 1
        pn = r.get("permitNumber")
        L = loc.get(str(r["pID"]))
        city = L[0] if L else None
        R["location_context"][(city or "unincorporated") if L else "no_parcel"] += 1
        if pn is None or str(pn).strip() == "":
            R["unresolved"]["null_number"] += 1
            continue
        if DATE_RX.match(str(pn).strip()):
            R["unresolved"]["date_placeholder"] += 1
            continue
        if L is None:
            R["unresolved"]["no_parcel"] += 1
            continue
        owner = distinctive_owner(s)
        if owner is not None and owner.startswith("G01") and sig_wunit[s]:
            wu, wn = cover2(sig_wunit[s])
            if sig_total_loc[s] >= 20 and wn / sig_total_loc[s] >= 0.9:
                R["unresolved"]["district_confined_format"] += 1
                R["native_detail"][f"{s} ({wn}/{sig_total_loc[s]} uses on {wu} parcels)"] += 1
                continue
        if owner is not None and sig_use[s][owner] < target_sig[i][s]:
            R["unresolved"]["format_native_to_group"] += 1
            R["native_detail"][f"{s} (group uses {target_sig[i][s]}, {owner} uses {sig_use[s][owner]})"] += 1
            continue
        if owner is None:
            # candidate tier: numeric/shared format that the parcel's own city also uses
            if city and sig_use.get(s, {}).get(city, 0) >= 50:
                yrs = sig_years.get((s, city), [])
                if y.isdigit() and yrs and min(yrs) - 1 <= int(y) <= max(yrs) + 1:
                    R["candidate"][f"{city} {units.get(city, city)}"] += 1
            reason = "no_named_match" if lettered(s) and s not in sig_use else "non_distinctive"
            R["unresolved"][reason] += 1
            continue
        yrs = sig_years.get((s, owner), [])
        year_ok = y.isdigit() and yrs and (min(yrs) - 1) <= int(y) <= (max(yrs) + 1)
        loc_ok = (owner.startswith("C") and owner == city) or (owner.startswith("G01") and city == "")
        if loc_ok and year_ok:
            name = units.get(owner) or ("DENTON COUNTY (" + owner + ")" if owner.startswith("G01") else owner)
            key = f"{owner} {name}"
            R["attributed"][key] += 1
            if len(R["evidence"][key]) < 3:
                R["evidence"][key].append({"pID": r["pID"], "permitNumber": pn, "issueDate": r.get("issueDate"),
                                           "signature": s, "parcelCityUnit": city or "unincorporated"})
        else:
            R["unresolved"]["format_location_conflict" if not loc_ok else "year_out_of_range"] += 1
            k2 = f"{'conflict' if not loc_ok else 'year_out_of_range'}: format={owner} parcel={city or 'unincorporated'}"
            R["unresolved_detail"] = R.get("unresolved_detail", collections.Counter())
            R["unresolved_detail"][k2] += 1

    out = {}
    for k, R in result.items():
        out[k] = {
            "unitName": units.get(k),
            "total": R["total"],
            "attributed": dict(R["attributed"].most_common()),
            "attributedTotal": sum(R["attributed"].values()),
            "unresolved": dict(R["unresolved"].most_common()),
            "unresolvedTotal": sum(R["unresolved"].values()),
            "unresolvedDetail": dict(R.get("unresolved_detail", collections.Counter()).most_common(10)),
            "candidateNotAttributed": dict(R["candidate"].most_common()),
            "formatNativeToGroup": dict(R["native_detail"].most_common(10)),
            "parcelCityUnitContext": dict(R["location_context"].most_common(12)),
            "evidenceSamples": R["evidence"],
        }
    json.dump(out, open(out_p, "w"), indent=1, default=str)
    for k, v in out.items():
        print(k, v["total"], "attributed", v["attributedTotal"], v["attributed"], "unresolved", v["unresolved"])
        if v["candidateNotAttributed"]:
            print("    candidates:", v["candidateNotAttributed"])
        if v["formatNativeToGroup"]:
            print("    native:", v["formatNativeToGroup"])
        if v["unresolvedDetail"]:
            print("   ", v["unresolvedDetail"])


if __name__ == "__main__":
    main()
