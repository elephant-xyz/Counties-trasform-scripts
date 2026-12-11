"""Prepare Plano + McKinney bulk permit sources for the kit's `permit-bulk snapshot`.

Inputs (already collected by the kit collectors):
  data/permits-bulk/plano-layer/page-*.json      Plano OpenData BuildingInspectionPermits (arcgis-layer, outSR 4326)
  data/permits-bulk/mckinney-archive/docs/*      McKinney Activity Details spreadsheets (Internet Archive, document-list)
  data/gis/pages/*.json.gz                       Collin CAD parcel polygons (4326, attribute propID)
  ../publish/county/tables                       County group tables (parcel ids + situs addresses)

Outputs in data/permits-bulk/:
  parcel-index.csv              parcel_id,address,zip,scope   (scope = situs city key)
  parcel-polygons-plano.geojson polygons whose bounding box touches the Plano points' extent
  plano-rows.ndjson             preparedPermitRowSchema rows
  mckinney-rows.ndjson          preparedPermitRowSchema rows (commercial permits in detail)
  plan.json                     snapshot plan
Run: uv run --no-project --with duckdb --with openpyxl python -I bin/prep-bulk-plano-mckinney.py <collin/run dir>
"""
import csv, glob, gzip, io, json, os, re, sys
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import duckdb
import openpyxl

RUN = os.path.abspath(sys.argv[1])
B = os.path.join(RUN, "data", "permits-bulk")
T = os.path.join(RUN, "..", "publish", "county", "tables")
CT = ZoneInfo("America/Chicago")
PLANO_LAYER = "https://maps.planogis.org/arcgiswad/rest/services/OpenData/BuildingInspectionPermits/FeatureServer/0"


def key(city):
    return re.sub(r"[^a-z0-9]+", "-", (city or "").lower()).strip("-") or "unknown"


def day(ms):
    if ms is None:
        return None
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).astimezone(CT).date().isoformat()


# ---- parcel index from the published County group ----
con = duckdb.connect()
rows = con.execute(f"""
  select pr.parcel_identifier,
         trim(regexp_replace(concat_ws(' ', a.street_number, a.street_pre_directional_text, a.street_name,
              a.street_suffix_type, a.street_post_directional_text), ' +', ' ', 'g')) addr,
         left(a.postal_code, 5) zip, upper(a.city_name) city
  from read_parquet('{T}/property/*.parquet') pr
  left join read_parquet('{T}/property_has_address/*.parquet') l on l.from_cid = pr.cid
  left join read_parquet('{T}/address/*.parquet') a on a.cid = l.to_cid
""").fetchall()
with open(os.path.join(B, "parcel-index.csv"), "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["parcel_id", "address", "zip", "scope"])
    for pid, addr, zip_, city in rows:
        w.writerow([pid, addr or "", zip_ or "", key(city) if city else ""])
roll = {r[0] for r in rows}
print("parcel-index rows", len(rows))

# ---- Plano rows ----
plano, xs, ys = [], [], []
for p in sorted(glob.glob(os.path.join(B, "plano-layer", "page-*.json"))):
    for ft in json.load(open(p))["features"]:
        a, g = ft["attributes"], ft.get("geometry") or {}
        pt = [g["x"], g["y"]] if g.get("x") is not None and g.get("y") is not None else None
        if pt:
            xs.append(pt[0]); ys.append(pt[1])
        addr = (a.get("SITE_ADDR") or "").strip()
        unit = (a.get("SITE_UNIT_NO") or "").strip()
        if addr and unit:
            addr = f"{addr} UNIT {unit}"
        ptype = " ".join(x for x in [re.sub(r"\s+", " ", a.get("PermitType") or "").strip(),
                                      (a.get("PermitSubType") or "").strip()] if x) or None
        plano.append({
            "id": f"oid-{a['OBJECTID']}",
            "permitNumber": (a.get("PERMIT_NO") or "").strip() or None,
            "permitType": ptype,
            "status": (a.get("STATUS") or "").strip() or None,
            "description": a.get("Description"),
            "issued": day(a.get("ISSUED")),
            "applied": day(a.get("APPLIED")),
            "finaled": day(a.get("FINALED")),
            "address": addr or None,
            "point": pt,
            "sourceUrl": f"{PLANO_LAYER}/query?where=OBJECTID%3D{a['OBJECTID']}&outFields=*&f=json",
        })
with open(os.path.join(B, "plano-rows.ndjson"), "w") as f:
    for r in plano:
        f.write(json.dumps(r) + "\n")
print("plano rows", len(plano), "with point", len(xs))

# ---- parcel polygons near Plano's points ----
pad = 0.01
bx = (min(xs) - pad, min(ys) - pad, max(xs) + pad, max(ys) + pad) if xs else None
kept = 0
with open(os.path.join(B, "parcel-polygons-plano.geojson"), "w") as f:
    f.write('{"type":"FeatureCollection","features":[')
    first = True
    for p in sorted(glob.glob(os.path.join(RUN, "data", "gis", "pages", "*.json.gz"))):
        for ft in json.load(gzip.open(p))["features"]:
            pid = ft["attributes"].get("propID")
            rings = (ft.get("geometry") or {}).get("rings")
            if pid is None or not rings:
                continue
            pid = str(pid).strip()
            if pid not in roll:
                continue
            fx = [c[0] for r in rings for c in r]; fy = [c[1] for r in rings for c in r]
            if bx and (max(fx) < bx[0] or min(fx) > bx[2] or max(fy) < bx[1] or min(fy) > bx[3]):
                continue
            f.write(("" if first else ",") + json.dumps({"type": "Feature", "properties": {"parcel_id": pid},
                                                         "geometry": {"rings": rings}}))
            first = False
            kept += 1
    f.write("]}")
print("plano-area polygons", kept, "bbox", bx)

# ---- McKinney commercial permits in detail ----
man = json.load(open(os.path.join(B, "mckinney-archive", "docs", "manifest.json")))
mck, seen = [], set()
for e in man:
    path = os.path.join(B, "mckinney-archive", "docs", e["file"])
    src = e["url"]  # the Internet Archive capture actually fetched
    if not e.get("present") or "Commercial" not in path or e.get("isPdf"):
        continue
    wb = openpyxl.load_workbook(io.BytesIO(open(path, "rb").read()), read_only=True, data_only=True)
    for ws in wb.worksheets:
        hdr = None
        for r in ws.iter_rows(values_only=True):
            v = [c.strip() if isinstance(c, str) else c for c in r]
            if hdr is None:
                if "Permit Number" in v and "Address" in v:
                    hdr = {name: i for i, name in enumerate(v) if isinstance(name, str)}
                continue
            num = v[hdr["Permit Number"]] if hdr["Permit Number"] < len(v) else None
            if not isinstance(num, str) or not re.match(r"^COM\d{4}-", num.strip()):
                continue
            num = num.strip()
            if num in seen:
                continue
            seen.add(num)
            iss = v[hdr.get("Permit Issue Date", -1)] if hdr.get("Permit Issue Date") is not None else None
            if isinstance(iss, datetime):
                iss = iss.date().isoformat()
            elif isinstance(iss, str) and re.match(r"^\d{2}/\d{2}/\d{4}$", iss.strip()):
                m, d, y = iss.strip().split("/"); iss = f"{y}-{m}-{d}"
            else:
                iss = None
            mck.append({
                "id": num,
                "permitNumber": num,
                "permitType": f"Commercial {v[hdr['Permit Type']]}".strip() if v[hdr["Permit Type"]] else "Commercial",
                "status": "Issued",
                "issued": iss,
                "address": v[hdr["Address"]],
                "sourceUrl": src,
                "sourceRole": "archived_copy",
            })
with open(os.path.join(B, "mckinney-rows.ndjson"), "w") as f:
    for r in mck:
        f.write(json.dumps(r) + "\n")
print("mckinney rows", len(mck))

plan = {
    "countyKey": "collin",
    "parcelIndex": "parcel-index.csv",
    "parcelPolygons": "parcel-polygons-plano.geojson",
    "parcelProperty": "parcel_id",
    "linkRules": ["parcel", "point_in_parcel", "address"],
    "sources": [
        {"sourceKey": "plano-gis-permits", "sourceSystem": "Plano OpenData BuildingInspectionPermits (ArcGIS)",
         "jurisdictionKey": "plano", "rows": "plano-rows.ndjson"},
        {"sourceKey": "mckinney-commercial-activity", "sourceSystem": "McKinney Commercial Activity Details (Internet Archive)",
         "jurisdictionKey": "mckinney", "rows": "mckinney-rows.ndjson"},
    ],
}
json.dump(plan, open(os.path.join(B, "plan.json"), "w"), indent=1)
print("plan written")
