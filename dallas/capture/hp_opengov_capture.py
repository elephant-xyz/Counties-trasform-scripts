"""Highland Park OpenGov (highlandparktx.portal.opengov.com) permit capture via location pages.

Why this route: public record search is turned off for the town and /records/<id> is 403 for
native (Dec 2024+) records, but /locations/<id> lists every record at an address (MyGov-migrated
and native). The page script (scripts/hp_opengov_page.js, injected into the user's Chrome) walks
location ids with the app's own router, reads the location and record models the page loaded,
and copies bundles to the clipboard:
  {"<locId>": {"url", "status": "ok"|"not-found"|"forbidden"|..., "text", "sha", "len", "rows"}}
where text is the JSON of {"location": {...}, "records": [...], "fetched_at"} and sha/len are
computed in the page over that same text (sha256 hex, UTF-16 length == Python str length for BMP).

Output: captures/permits/highland-park/locations/<locId>.json (overwritten on re-save)
        captures/permits/highland-park/manifest.jsonl (one line per id; readers take the newest)

Usage: hp_opengov_capture.py import-bundle <bundle.json>
       hp_opengov_capture.py status
"""
import datetime
import hashlib
import json
import os
import sys

WD = os.environ["DALLAS_WORKDIR"]
OUT = f"{WD}/captures/permits/highland-park"
MAN = f"{OUT}/manifest.jsonl"


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")


def manifest():
    if not os.path.exists(MAN):
        return {}
    last = {}
    for line in open(MAN):
        e = json.loads(line)
        last[str(e["location_id"])] = e
    return last


def import_bundle(path):
    bundle = json.load(open(path, encoding="utf-8"))
    os.makedirs(f"{OUT}/locations", exist_ok=True)
    n_ok = n_other = n_rec = 0
    with open(MAN, "a") as man:
        for loc_id, b in sorted(bundle.items(), key=lambda kv: int(kv[0])):
            if b["status"] != "ok":
                man.write(json.dumps({"kind": b["status"], "location_id": loc_id, "url": b["url"],
                                      "fetched_at": b.get("fetched_at") or now()}) + "\n")
                n_other += 1
                continue
            text = b["text"]
            if hashlib.sha256(text.encode("utf-8")).hexdigest() != b["sha"] or len(text) != b["len"]:
                sys.exit(f"MISMATCH bundle entry {loc_id}")
            doc = json.loads(text)
            recs = doc["records"]
            if b.get("rows") is not None and b["rows"] != len(recs):
                print(f"WARN {loc_id}: {len(recs)} records vs {b['rows']} table rows on the page")
            body = json.dumps({"source": b["url"], **doc}, indent=1, ensure_ascii=False).encode()
            open(f"{OUT}/locations/{loc_id}.json", "wb").write(body)
            man.write(json.dumps({"kind": "location", "location_id": loc_id, "url": b["url"],
                                  "address": doc["location"].get("fullAddress"),
                                  "dcad_account": doc["location"].get("mbl"), "records": len(recs),
                                  "table_rows": b.get("rows"), "fetched_at": doc["fetched_at"],
                                  "file": f"locations/{loc_id}.json",
                                  "sha256": hashlib.sha256(body).hexdigest(), "bytes": len(body)}) + "\n")
            n_ok += 1
            n_rec += len(recs)
    print(f"imported {n_ok} locations ({n_rec} records), {n_other} non-location ids")


def status():
    m = manifest()
    kinds = {}
    for e in m.values():
        kinds[e["kind"]] = kinds.get(e["kind"], 0) + 1
    locs = [e for e in m.values() if e["kind"] == "location"]
    ids = sorted(int(k) for k in m)
    print(f"ids seen {len(m)}" + (f" (range {ids[0]}-{ids[-1]})" if ids else "") + f", by kind {kinds}")
    print(f"locations {len(locs)}, records {sum(e['records'] for e in locs)}, "
          f"with DCAD account {sum(bool(e.get('dcad_account')) for e in locs)}, "
          f"row mismatches {sum(e.get('table_rows') not in (None, e['records']) for e in locs)}")


if __name__ == "__main__":
    cmd = sys.argv[1:2]
    if cmd == ["import-bundle"]:
        import_bundle(sys.argv[2])
    else:
        status()
