#!/usr/bin/env python3
"""Workstream A: link BID permits that carry no RE number but an address and ADDRESS_ID.

Route 1 (id): other BID records with the same ADDRESS_ID that carry a well-formed RE. Accepted only
             when all of them name exactly one RE and that RE is in the published county group.
Route 2 (address text): exact normalised street address + ZIP against the published county group's
             situs addresses, only for records route 1 gave nothing for. Accepted only when exactly
             one published parcel has that address. No fuzzy matching.
Writes <out>/links.jsonl (one line per linked RecordID), <out>/link-summary.json, <out>/link-sample-50.tsv
"""
import collections, glob, gzip, json, os, random, re, sys

W = __import__("os").environ["DUVAL_WORK_DIR"]  # work folder: raw/, full/, county-rebuild/
out = sys.argv[1]; os.makedirs(out, exist_ok=True)
RE_OK = re.compile(r"^\d{6}[ -]?\d{4}$")
DIRS = {"N", "S", "E", "W", "NE", "NW", "SE", "SW"}
DIRWORD = {"NORTH": "N", "SOUTH": "S", "EAST": "E", "WEST": "W"}


def norm_street(s):
    """'7098 S BEECHFERN LN' and '7098 BEECHFERN LN S' -> ('7098', 'BEECHFERN LN', 'S'). None when there is no leading house number."""
    t = re.sub(r"[^A-Z0-9 ]", " ", (s or "").upper()).split()
    if len(t) < 2 or not t[0].isdigit(): return None
    t = [DIRWORD.get(x, x) for x in t]
    dirs = sorted(x for x in t[1:] if x in DIRS)
    rest = [x for x in t[1:] if x not in DIRS]
    if not rest: return None
    return (t[0].lstrip("0") or "0", " ".join(rest), " ".join(dirs))


# published situs addresses
pub = {}; by_addr = collections.defaultdict(set)
for line in open(W + "/county-published/identity.jsonl"):
    r = json.loads(line); a = json.loads(r["address"]); pid = r["parcel_identifier"]
    ua = a.get("unnormalized_address") or ""
    pub[pid] = ua
    k = norm_street(ua.split(",")[0])
    z = (a.get("postal_code") or "")[:5]
    if k and z: by_addr[k + (z,)].add(pid)
print("published parcels", len(pub), "distinct address keys", len(by_addr), flush=True)

id_res = collections.defaultdict(collections.Counter)
cands = []
for f in sorted(glob.glob(W + "/raw/bid/pages/*.json.gz")):
    for ft in json.load(gzip.open(f))["features"]:
        a = ft["attributes"]; re_ = (a.get("RE") or "").strip(); aid = a.get("ADDRESS_ID")
        if re_:
            if aid is not None and RE_OK.match(re_): id_res[aid][re.sub(r"\D", "", re_) + "R"] += 1
        elif a.get("RecordID") is not None:
            cands.append({k: a.get(k) for k in ("RecordID", "ADDR", "APTNUM", "CITY", "ZIPCODE", "ADDRESS_ID", "FullPermitNumber", "GEOSCORE")} | {"page": os.path.basename(f)})
c = collections.Counter(); links = []
c["no_re_records"] = len(cands)
for r in cands:
    addr = (r["ADDR"] or "").strip(); aid = r["ADDRESS_ID"]
    if not addr and aid is None: c["no_address_and_no_address_id"] += 1; continue
    if addr and aid is not None: c["with_addr_and_address_id"] += 1
    method = pid = None
    if aid is not None and aid in id_res:
        res = id_res[aid]
        if len(res) == 1:
            (p, n), = res.items()
            if p in pub: method, pid = "address_id", p; r["id_support"] = n
            else: c["id_route_single_re_not_in_published_group"] += 1
        else: c["id_route_ambiguous_more_than_one_re"] += 1; r["amb"] = True
    elif aid is not None: c["id_route_no_other_record_with_re"] += 1
    if not pid and not r.get("amb") and addr:
        k = norm_street(addr); z = (r["ZIPCODE"] or "").strip()[:5]
        if (r["APTNUM"] or "").strip(): c["text_route_skipped_has_unit"] += 1
        elif not k or not z: c["text_route_no_house_number_or_zip"] += 1
        else:
            m = by_addr.get(k + (z,), ())
            if len(m) == 1: method, pid = "address_text", next(iter(m))
            elif len(m) > 1: c["text_route_ambiguous_more_than_one_parcel"] += 1
            else: c["text_route_no_match"] += 1
    if pid:
        c["linked_by_" + method] += 1; c["linked_city_" + str(r["CITY"])] += 1
        links.append({"RecordID": r["RecordID"], "parcel_identifier": pid, "method": method, "ADDRESS_ID": aid,
                      "permit_address": ", ".join(x for x in (addr, (r["CITY"] or ""), (r["ZIPCODE"] or "")) if x),
                      "parcel_address": pub[pid], "page": r["page"], "id_support": r.get("id_support")})
    else: c["left_unlinked"] += 1
# cross-check: where both routes are possible, do they agree?
agree = dis = 0
for l in links:
    if l["method"] == "address_id":
        k = norm_street(l["permit_address"].split(",")[0])
        z = l["permit_address"].split(",")[-1].strip()[:5]
        m = by_addr.get(k + (z,), ()) if k else ()
        if len(m) == 1:
            if next(iter(m)) == l["parcel_identifier"]: agree += 1
            else: dis += 1
c["id_links_where_text_route_also_unique_and_agrees"] = agree; c["id_links_where_text_route_also_unique_and_disagrees"] = dis
with open(out + "/links.jsonl", "w") as fh:
    for l in links: fh.write(json.dumps(l) + "\n")
random.seed(20261127)
with open(out + "/link-sample-50.tsv", "w") as fh:
    fh.write("RecordID\tmethod\tpermit_address\tparcel_address\tRE\n")
    for l in random.sample(links, min(50, len(links))):
        fh.write("%s\t%s\t%s\t%s\t%s\n" % (l["RecordID"], l["method"], l["permit_address"], l["parcel_address"], l["parcel_identifier"]))
c["linked_total"] = len(links); c["linked_distinct_parcels"] = len(set(l["parcel_identifier"] for l in links))
json.dump(dict(sorted(c.items())), open(out + "/link-summary.json", "w"), indent=1)
print(json.dumps(dict(sorted(c.items())), indent=1))
