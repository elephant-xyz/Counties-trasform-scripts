"""Harvest permits from a MyGov public portal, one Collin parcel address at a time.

MyGov has no list search: the Address Lookup returns location ids for a typed address,
and getLocationModuleProjects(module=pi) returns that location's permits. For every
distinct situs address of the city's parcels (from the published County group tables),
the harvester looks the address up, keeps locations whose address starts with the same
house number and street name, and fetches their permits. Resumable via journal.

Writes (outside Git) to run/data/permits-portals/<city>/:
  journal.jsonl   {"addr", "pids", "locations": [{"location_id","address","projects":[...]}]}
  harvest.json    summary

Usage: python3 -I portals/harvest-mygov.py <city> <tenant> <CITY_NAME_IN_TABLES> [delay]
"""
import json, os, re, sys, time, datetime, urllib.request, urllib.parse, http.cookiejar
import duckdb

city, tenant, cname = sys.argv[1], sys.argv[2], sys.argv[3].upper()
delay = float(sys.argv[4]) if len(sys.argv) > 4 else 0.4
here = os.path.dirname(os.path.abspath(__file__))
T = os.path.join(here, "..", "publish", "county", "tables")
out = os.path.join(here, "..", "run", "data", "permits-portals", city)
os.makedirs(out, exist_ok=True)
BASE = "https://public.mygov.us"

addrs = duckdb.sql(f"""
  select upper(trim(a.street_number)) num, upper(trim(coalesce(a.street_pre_directional_text,'')||' '||a.street_name)) st,
         list(distinct pr.parcel_identifier) pids
  from read_parquet('{T}/property/*.parquet') pr
  join read_parquet('{T}/property_has_address/*.parquet') l on l.from_cid = pr.cid
  join read_parquet('{T}/address/*.parquet') a on a.cid = l.to_cid
  where upper(a.city_name) = '{cname}' and nullif(trim(a.street_number),'') is not null and a.street_name is not null
  group by 1, 2 order by 2, 1""").fetchall()

jar = http.cookiejar.CookieJar()
op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
op.addheaders = [("User-Agent", "Mozilla/5.0"), ("X-Requested-With", "XMLHttpRequest")]


def session():
    op.open(f"{BASE}/{tenant}/lookup", timeout=60).read()


def post(path, data):
    for a in range(5):
        try:
            r = json.load(op.open(urllib.request.Request(BASE + path, data=urllib.parse.urlencode(data).encode()), timeout=90))
            time.sleep(delay)
            return r
        except Exception:
            if a == 4:
                raise
            time.sleep(15 * (a + 1))
            session()


def norm(s):
    return re.sub(r"\s+", " ", re.sub(r"[^A-Z0-9 ]", " ", s.upper())).strip()


journal = os.path.join(out, "journal.jsonl")
done = set()
if os.path.exists(journal):
    for l in open(journal):
        done.add(json.loads(l)["addr"])
session()
n_loc = n_proj = 0
with open(journal, "a") as jf:
    for i, (num, st, pids) in enumerate(addrs):
        key = f"{num} {norm(st)}"
        if key in done:
            continue
        res = post(f"/{tenant}/getLookupResults", {"address_search": key})
        locs = []
        for r in res or []:
            a = norm(r.get("address") or "")
            # the lookup may prefix a business name; require "<num> <street...>" as a whole-word run
            if re.search(rf"(^| ){re.escape(num)} {re.escape(norm(st))}( |$)", a):
                pj = post("/oac/home/getLocationModuleProjects", {"module": "pi", "location_id": r["location_id"]})
                locs.append({"location_id": r["location_id"], "address": r.get("address"), "projects": (pj or {}).get("projects", [])})
                n_loc += 1; n_proj += len(locs[-1]["projects"])
        jf.write(json.dumps({"addr": key, "pids": pids, "locations": locs}) + "\n"); jf.flush()
        if i % 500 == 0:
            print(f"{i}/{len(addrs)} addresses, locations {n_loc}, permits {n_proj}", flush=True)

rows = [json.loads(l) for l in open(journal)]
perm = {(p["id"]) for r in rows for loc in r["locations"] for p in loc["projects"]}
summary = {"city": city, "tenant": tenant, "addresses": len(addrs), "journaled": len(rows),
           "addresses_with_location": sum(1 for r in rows if r["locations"]), "unique_permits": len(perm),
           "finished_at": datetime.datetime.utcnow().isoformat() + "Z"}
json.dump(summary, open(os.path.join(out, "harvest.json"), "w"), indent=1)
print(json.dumps(summary))
