#!/usr/bin/env python3
"""Add the newly linked no-RE permits to the cloned property directories in full-v2/convert/properties.

Existing permit files are not touched: new permits are appended as property_improvement_<N+1..>.json with
their relationship files, and only the Property Improvement root file of an affected parcel is rewritten.
A parcel with no permit before gets a new directory with the published Seed blocks.
Records are built by the same mapping code as the published archive (scripts/convert_permits.py).
Usage: add_links_v2.py <links-final.jsonl> <props-dir> <summary-out.json>
"""
import collections, gzip, json, os, sys

W = __import__("os").environ["DUVAL_WORK_DIR"]  # work folder: raw/, full/, county-rebuild/
links_path, props, summary_out = sys.argv[1:4]
SEED = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
PI = "bafkreicyzywzwhmguojpi2otgrwsyi37le3u4lnavljbxu76cnrudxaxfu"
# the published mapping code: everything in convert_permits.py above its "identity" section
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "convert_permits.py")).read()
head = src[:src.index("# ---- identity ----")]
g = {}
argv = sys.argv
sys.argv = ["convert_permits.py", W + "/raw/bid", "-", "-", SEED, PI, "--snapshot-date", "2026-11-26"]
exec(compile(head, "convert_permits_head", "exec"), g)
sys.argv = argv
old = json.load(open(W + "/full/convert/convert-summary.json"))
g["BULK_DAYS"].update(old["bulk_stamp_days_quarantined"])
build, source_request, link = g["build"], g["source_request"], g["link"]
dump = lambda o: json.dumps(o, separators=(",", ":"), ensure_ascii=False) + "\n"

links = [json.loads(l) for l in open(links_path)]
receipts = {}
for line in open(W + "/raw/bid/receipts.jsonl"):
    r = json.loads(line); receipts[r["file"]] = r
by_page = collections.defaultdict(dict)
for l in links: by_page[l["page"]][l["RecordID"]] = l
by_parcel = collections.defaultdict(list)
for page, want in by_page.items():
    request = source_request(receipts[page])
    for ft in json.load(gzip.open(W + "/raw/bid/pages/" + page))["features"]:
        a = ft["attributes"]
        if a.get("RecordID") in want:
            assert not (a.get("RE") or "").strip()
            l = want[a["RecordID"]]
            rec, sort, _ = build(a, request)
            by_parcel[l["parcel_identifier"]].append((sort, rec, l))
assert sum(len(v) for v in by_parcel.values()) == len(links), "a linked record was not found in its page"

identity = {}
for line in open(W + "/county-published/identity.jsonl"):
    r = json.loads(line)
    if r["parcel_identifier"] in by_parcel: identity[r["parcel_identifier"]] = r
c = collections.Counter(); written = []
for pid, items in sorted(by_parcel.items()):
    d = os.path.join(props, pid)
    if os.path.isdir(d):
        root = json.load(open(os.path.join(d, PI + ".json")))
        rels = root["relationships"]["property_has_property_improvement"]; n = len(rels)
        assert os.path.exists(os.path.join(d, "property_improvement_%d.json" % n)) and not os.path.exists(os.path.join(d, "property_improvement_%d.json" % (n + 1)))
        existing = set(json.load(open(os.path.join(d, "property_improvement_%d.json" % i)))["request_identifier"] for i in range(1, n + 1))
        c["parcels_that_already_had_permits"] += 1
    else:
        idn = identity[pid]; os.mkdir(d); rels = []; n = 0; existing = set()
        for fn, body in (("parcel.json", idn["parcel"] + "\n"), ("address.json", idn["address"] + "\n"), ("property.json", idn["property"] + "\n"),
                         ("relationship_address_parcel.json", dump({"from": link("address.json"), "to": link("parcel.json")})),
                         (SEED + ".json", dump({"label": "Seed", "relationships": {"address_has_parcel": link("relationship_address_parcel.json")}}))):
            open(os.path.join(d, fn), "w").write(body)
        c["parcels_gaining_their_first_permit"] += 1
    for sort, rec, l in sorted(items, key=lambda x: x[0]):
        assert rec["request_identifier"] not in existing
        n += 1
        open(os.path.join(d, "property_improvement_%d.json" % n), "w").write(dump(rec))
        open(os.path.join(d, "relationship_property_property_improvement_%d.json" % n), "w").write(dump({"from": link("property.json"), "to": link("property_improvement_%d.json" % n)}))
        rels.append(link("relationship_property_property_improvement_%d.json" % n))
        c["permits_added"] += 1; c["permits_added_by_" + l["method"]] += 1
        written.append({"RecordID": l["RecordID"], "parcel_identifier": pid, "method": l["method"], "agreeing_methods": l["agreeing_methods"],
                        "true_location_flag": l.get("true_location_flag"), "file": "property_improvement_%d.json" % n})
    open(os.path.join(d, PI + ".json"), "w").write(dump({"label": "Property Improvement", "relationships": {"property_has_property_improvement": rels}}))
with open(os.path.join(os.path.dirname(summary_out), "added-permits.jsonl"), "w") as fh:
    for w_ in written: fh.write(json.dumps(w_) + "\n")
summary = {"published_before": {"permits": old["permits_written"], "properties": old["properties_written"]},
           "added": dict(sorted(c.items())),
           "after": {"permits": old["permits_written"] + c["permits_added"], "properties": old["properties_written"] + c["parcels_gaining_their_first_permit"]},
           "new_record_mapping_stats": {k: v for k, v in g["stats"].items()}, "new_record_quarantined_dates": dict(g["quarantine"]),
           "findings": ["The meaning of the City's TRUE_LOCATION flag (1 = located on the parcel, 2 = street-interpolated, 4 = not located) is inferred from the data, not documented by the source.",
                        "276 spatial-only links carry flag 2; the spatial rule was right for 32 of 34 flag-2 records in the validation sample (94%).",
                        "77 spatial-only links with flag 4 or 5 were dropped: no validation sample exists for them.",
                        "Link method per added permit is in added-permits.jsonl; the lexicon has no field for it, so it is not in the archive."]}
json.dump(summary, open(summary_out, "w"), indent=1)
print(json.dumps(summary["added"]), json.dumps(summary["after"]))
