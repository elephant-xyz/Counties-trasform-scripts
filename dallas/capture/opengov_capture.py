"""Grapevine OpenGov (grapevinetx.portal.opengov.com) permit capture: save location pages read from Chrome.

Why no harvester: the portal's API sits behind Cloudflare Turnstile and returns 403 to scripts; the in-app browser
pane fails Turnstile (600010). In the user's own Chrome (Claude in Chrome) the public search works with no click.
Each Dallas-County address is searched in the page, its location page (/locations/<id>) is opened, and the
records the page itself loaded (Ember store: location + record models, null fields dropped) are read with a DOM-side
script and handed to this script as one JSON file per location.

Input page JSON: {"query": "<search text>", "dcad_accounts": [...], "url": ".../locations/<id>",
                  "location": {...}, "records": [{...}, ...]}
Output: captures/permits/grapevine/locations/<locationID>.json (overwritten on re-save)
        captures/permits/grapevine/manifest.jsonl (query, location, record count, fetched_at, sha256);
        readers take the newest line per file.

Usage: opengov_capture.py save <page.json> [...]
       opengov_capture.py miss "<query>" <dcad_account> [...]   # searched, no matching location
       opengov_capture.py status
"""
import json, os, sys, hashlib, datetime

WD = os.environ["DALLAS_WORKDIR"]
OUT = f"{WD}/captures/permits/grapevine"
MAN = f"{OUT}/manifest.jsonl"
ACCTS = f"{WD}/work/grapevine/dcad_accounts.json"


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")


def append(ent):
    os.makedirs(OUT, exist_ok=True)
    with open(MAN, "a") as f:
        f.write(json.dumps(ent) + "\n")


def save(path):
    p = json.load(open(path))
    loc_id = str(p["location"].get("id") or p["url"].rstrip("/").split("/")[-1])
    fetched = p.get("fetched_at") or now()
    doc = {"source": p["url"], "query": p["query"], "dcad_accounts": p.get("dcad_accounts", []),
           "location": p["location"], "records": p["records"], "fetched_at": fetched}
    body = json.dumps(doc, indent=1, ensure_ascii=False).encode()
    os.makedirs(f"{OUT}/locations", exist_ok=True)
    open(f"{OUT}/locations/{loc_id}.json", "wb").write(body)
    append({"kind": "location", "query": p["query"], "dcad_accounts": doc["dcad_accounts"], "location_id": loc_id,
            "records": len(p["records"]), "fetched_at": fetched, "file": f"locations/{loc_id}.json",
            "sha256": hashlib.sha256(body).hexdigest(), "bytes": len(body)})
    print(f"location {loc_id} ({p['location'].get('fullAddress') or p['query']}): {len(p['records'])} records")


LK = ['mbl', 'streetNo', 'streetName', 'unit', 'postalCode', 'latitude', 'longitude', 'buildingType', 'subdivision',
      'name', 'ownerName', 'ownerStreetName', 'ownerCity', 'ownerState', 'ownerPostalCode']
RK = ['recordNo', 'recordTypeID', 'status', 'dateSubmitted', 'dateCreated', 'expirationDate', 'historicalPermitNo',
      'mbl', 'unit', 'buildingType', 'occupancyType', 'description', 'projectLabel']


def save_tsv(path, url, query, sha12, length):
    """TSV read from the page in slices (L location line, R record lines, T record-type names).
    sha12/length are computed in the page over the same text; a mismatch means a transcription error."""
    raw = open(path, encoding="utf-8").read()
    if raw.endswith("\n"):
        raw = raw[:-1]
    got = hashlib.sha256(raw.encode()).hexdigest()[:12]
    if got != sha12 or len(raw) != int(length):
        sys.exit(f"MISMATCH {path}: sha12 {got} vs {sha12}, len {len(raw)} vs {length}")
    loc, recs, types = {}, [], {}
    for line in raw.split("\n"):
        c = line.split("\t")
        if c[0] == "L":
            loc = {"id": c[1], **{k: v for k, v in zip(LK, c[2:]) if v}}
        elif c[0] == "R":
            recs.append({"id": c[1], **{k: v for k, v in zip(RK, c[2:]) if v}})
        elif c[0] == "T":
            types[c[1]] = c[2]
    for r in recs:
        r["recordTypeName"] = types.get(r.get("recordTypeID"))
    tmp = path + ".json"
    json.dump({"url": url, "query": query, "dcad_accounts": [loc["mbl"]] if loc.get("mbl") else [],
               "location": loc, "records": recs}, open(tmp, "w"))
    save(tmp)


def miss(query, accts):
    append({"kind": "miss", "query": query, "dcad_accounts": accts, "fetched_at": now()})
    print(f"miss: {query} {accts}")


def status():
    accts = json.load(open(ACCTS))
    seen = {}
    for e in map(json.loads, open(MAN)) if os.path.exists(MAN) else []:
        for a in e.get("dcad_accounts", []):
            seen[a] = e
    files = {e["file"]: e for e in map(json.loads, open(MAN)) if e.get("file")} if os.path.exists(MAN) else {}
    print(f"locations saved {len(files)}, records {sum(e['records'] for e in files.values())}")
    print(f"DCAD accounts covered {sum(a['account'] in seen for a in accts)}/{len(accts)} "
          f"(hit {sum(seen.get(a['account'], {}).get('kind') == 'location' for a in accts)}, "
          f"miss {sum(seen.get(a['account'], {}).get('kind') == 'miss' for a in accts)})")
    for a in accts:
        if a["account"] not in seen:
            print("  todo", a["account"], a["street_num"], a["street"])


if __name__ == "__main__":
    cmd = sys.argv[1:2]
    if cmd == ["save"]:
        for a in sys.argv[2:]:
            save(a)
    elif cmd == ["import-bundle"]:  # import-bundle <bundle.json>: {locId: {url, text, sha, len, rows}} copied from the page
        os.makedirs(f"{WD}/work/grapevine/tsv", exist_ok=True)
        for loc_id, b in sorted(json.load(open(sys.argv[2])).items()):
            if hashlib.sha256(b["text"].encode()).hexdigest() != b["sha"] or len(b["text"]) != b["len"]:
                sys.exit(f"MISMATCH bundle entry {loc_id}")
            if b["text"].count("\nR\t") != b["rows"]:
                print(f"WARN {loc_id}: {b['text'].count(chr(10) + 'R' + chr(9))} records vs {b['rows']} table rows")
            p = f"{WD}/work/grapevine/tsv/{loc_id}.tsv"
            open(p, "w", encoding="utf-8").write(b["text"])
            save_tsv(p, b["url"], f"location {loc_id}", b["sha"][:12], b["len"])
    elif cmd == ["save-tsv"]:  # save-tsv <file.tsv> <url> <query> <sha12> <length>
        save_tsv(*sys.argv[2:7])
    elif cmd == ["miss"]:
        miss(sys.argv[2], sys.argv[3:])
    else:
        status()
