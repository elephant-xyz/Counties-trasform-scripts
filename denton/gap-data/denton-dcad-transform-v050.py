#!/usr/bin/env python3
"""Denton County TX appraisal transform v0.5.0 (gap fill) -- runs the published v0.4.0 transform
(runtime/bin/denton-dcad-transform.py, imported unchanged) and adds, each with the source request of the file that carried it:
  * tax history 2015-2025 (one tax_<year>.json per certified/corrected DCAD roll; GET of that roll ZIP)
  * 2026 tax: county/city/school/special-district taxable values, homestead cap loss, productivity (ag) value
  * tax_exemption per 2026 taxing unit (HS->Homestead, OV65/OV65S->Senior, DP/DV*/DVHS*->Wid/Vet/Dis), linked
    tax_jurisdiction_has_tax_exemption
  * owner mailing address (unnormalized) for each emitted person/company: person_has_mailing_address / company_has_mailing_address
  * structure: exterior_wall_material_primary, foundation_type, roof_covering_material (only unambiguous codes)
  * utility (only where DCAD records CHCA central heat + central air)
  * layout: bedrooms, full/half baths, attached/detached garage, carport, pool, porch, patio, deck, barn (from DCAD improvement details)
  * geometry polygon (DCAD Parcels_Certified_2026 layer; GET of nightly_geodatabase.gdb.zip) as a second parcel_has_geometry
  * flood_storm_information (FEMA NFHL point-on-surface join; GET of the NFHL query page that carried the zone polygon)
Inputs: the 2026 certified JSON ZIP (streamed) + gap-data/tables/*.parquet (bin/build_gap_tables.py, bin/build_gis_joins.py).
v0.5.1 adds: tax_jurisdiction + tax_exemption for every 2015-2025 roll year (same roll ZIP provenance as that year's tax);
  utility.sewer_type = Septic where a Denton County OSSF (on-site sewage facility) permit point lies inside the DCAD parcel
  polygon (own provenance: GET of the county GIS OSSF query page); property.number_of_units_type One..Four from imprvUnits.
Usage: denton-dcad-transform-v050.py <json.zip> <tables-dir> <out-dir> [--pids file] [--limit N]"""
import urllib.parse, argparse, gzip, hashlib, importlib.util, io, json, os, re, sys, zipfile, urllib.request
from collections import Counter, defaultdict
import duckdb
HERE = os.path.dirname(os.path.abspath(__file__))
V04 = os.path.join(HERE, "..", "..", "runtime", "bin", "denton-dcad-transform.py")
spec = importlib.util.spec_from_file_location("v04", V04); v04 = importlib.util.module_from_spec(spec); spec.loader.exec_module(v04)
TRANSFORM_VERSION = "denton-dcad-certified-json-v0.5.1-gap"
s, num, intval, link = v04.s, v04.num, v04.intval, v04.link
EX_TYPE = {"HS": "Homestead", "OV65": "Senior", "OV65S": "Senior", "DP": "Wid/Vet/Dis", "DPS": "Wid/Vet/Dis",
           "DV1": "Wid/Vet/Dis", "DV1S": "Wid/Vet/Dis", "DV2": "Wid/Vet/Dis", "DV2S": "Wid/Vet/Dis", "DV3": "Wid/Vet/Dis",
           "DV3S": "Wid/Vet/Dis", "DV4": "Wid/Vet/Dis", "DV4S": "Wid/Vet/Dis", "DVHS": "Wid/Vet/Dis", "DVHSS": "Wid/Vet/Dis"}
WALL = {"BRICK": "Brick", "WOOD": "Wood Siding", "STUCCO": "Stucco", "VINYL": "Vinyl Siding", "METAL": "Metal Siding"}
FOUND = {"SLAB": "Slab on Grade", "PIER/BEAM": "Pier and Beam", "PIER": "Pier and Beam"}
ROOF = {"Wood Shingle": "Wood Shingle"}
LAYOUT_DETAIL = {"AG": "Attached Garage", "DG": "Detached Garage", "CP": "Carport", "PL": "Outdoor Pool", "OP": "Open Porch",
                 "PA": "Patio", "DK": "Deck", "BARN": "Barn", "GZ": "Gazebo", "SP": "Hot Tub / Spa Area"}
LAYOUT_NULLS = ["flooring_material_type", "has_windows", "window_design_type", "window_material_type", "window_treatment_type",
  "furnished", "paint_condition", "flooring_wear", "clutter_level", "visible_damage", "countertop_material",
  "cabinet_style", "fixture_finish_quality", "design_style", "natural_light_quality", "decor_elements", "pool_type",
  "pool_equipment", "spa_type", "safety_features", "view_type", "lighting_features", "condition_issues", "pool_condition",
  "pool_surface_type", "pool_water_quality"]
UTIL_NULLS = ["public_utility_type", "sewer_type", "water_source_type", "plumbing_system_type", "plumbing_system_type_other_description",
  "electrical_panel_capacity", "electrical_wiring_type", "hvac_condensing_unit_present", "electrical_wiring_type_other_description",
  "solar_panel_type", "solar_panel_type_other_description", "smart_home_features", "smart_home_features_other_description",
  "hvac_unit_condition", "hvac_unit_issues"]

def load(tables, want):
    c = duckdb.connect()
    def q(sql):
        return c.execute(sql).fetchall()
    flt = ""
    if want is not None:
        c.execute("create table w(pid varchar)"); c.executemany("insert into w values (?)", [(p,) for p in want]); flt = "where cast(pid as varchar) in (select pid from w)"
    D = defaultdict(lambda: defaultdict(list))
    for r in q(f"select cast(pid as varchar), tax_year, market, appraised, assessed, cap_loss, land, building, ag_use, county_taxable, city_taxable, school_taxable, special_taxable, source_url from read_parquet('{tables}/tax_history.parquet') {flt}"):
        D[r[0]]["tax"].append(r)
    for r in q(f"select cast(pid as varchar), unit_name, exemptionCode, exemption_amount, unit_taxable from read_parquet('{tables}/tax_exemption_2026.parquet') {flt}"):
        D[r[0]]["ex"].append(r)
    for r in q(f"select pID, ownerID, addrDeliveryLine, addrUnitDesignator, addrCity, addrState, addrZip, addrCountry, addrFreeForm1, addrFreeForm2, addrFreeForm3 from read_parquet('{tables}/dcad2026_owner_mail.parquet') {flt.replace('cast(pid as varchar)', 'pID')}"):
        D[r[0]]["mail"].append(r)
    for r in q(f"select pID, pDetailID, featureName, featureCode from read_parquet('{tables}/dcad2026_imprv_feature.parquet') {flt.replace('cast(pid as varchar)', 'pID')}"):
        D[r[0]]["feat"].append(r)
    for r in q(f"select pID, pImprovementID, pDetailID, imprvDetailType, area from read_parquet('{tables}/dcad2026_imprv_detail.parquet') {flt.replace('cast(pid as varchar)', 'pID')}"):
        D[r[0]]["det"].append(r)
    for r in q(f"select pID, pImprovementID, imprvType, exteriorWall from read_parquet('{tables}/dcad2026_improvement.parquet') {flt.replace('cast(pid as varchar)', 'pID')}"):
        D[r[0]]["imp"].append(r)
    if os.path.exists(f"{tables}/parcel_polygon.parquet"):
        for r in q(f"select pid, polygon_json, source_url from read_parquet('{tables}/parcel_polygon.parquet') {flt}"):
            D[r[0]]["poly"].append(r)
    if os.path.exists(f"{tables}/parcel_flood.parquet"):
        for r in q(f"select pid, flood_zone, point_in_sfha, map_version, zone_request, panel_number, panel_effective_date, community_id from read_parquet('{tables}/parcel_flood.parquet') {flt}"):
            D[r[0]]["flood"].append(r)
    if os.path.exists(f"{tables}/tax_unit_legacy.parquet"):
        for r in q(f"select pid, tax_year, code, unit_name, utype, taxable, hs_amt, ov65_amt, dp_amt, dv_amt, source_url from read_parquet('{tables}/tax_unit_legacy.parquet') {flt}"):
            D[r[0]]["units"].append(r)
    if os.path.exists(f"{tables}/parcel_ossf.parquet"):
        for r in q(f"select pid, ossf_permit, request from read_parquet('{tables}/parcel_ossf.parquet') {flt} order by ossf_permit"):
            D[r[0]]["ossf"].append(r)
    return D

def get_req(u_):
    u = urllib.parse.urlsplit(u_)
    mvq = {k: [v] for k, v in urllib.parse.parse_qsl(u.query, keep_blank_values=True)}
    return {"method": "GET", "url": urllib.parse.urlunsplit((u.scheme, u.netloc, u.path, "", "")), "multiValueQueryString": mvq}

UNITS_TYPE = {1: "One", 2: "Two", 3: "Three", 4: "Four"}
LEG_EX = (("hs_amt", "Homestead"), ("ov65_amt", "Senior"), ("dp_amt", "Wid/Vet/Dis"), ("dv_amt", "Wid/Vet/Dis"))

def money(v):
    return None if v is None else float(v)

def augment(rec, files, warnings, d, manifest):
    pid = s(rec.get("pID"))
    county = next(k for k in files if k.startswith(manifest["County"]["ipfsCid"]))
    rel = files[county]["relationships"]
    base = {"source_http_request": v04.REQ, "request_identifier": pid}
    # --- tax 2026 extra fields + history years
    for r in d.get("tax", []):
        (_, year, market, appraised, assessed, cap, land, bldg, ag, cty, city, sch, spec, url) = r
        extra = {"county_taxable_value_amount": money(cty), "city_taxable_value_amount": money(city),
                 "school_taxable_value_amount": money(sch), "special_district_taxable_value_amount": money(spec),
                 "homestead_cap_loss_amount": money(cap) if cap else None, "agricultural_valuation_amount": money(ag) if ag else None}
        extra = {k: v for k, v in extra.items() if v is not None}
        name = f"tax_{year}.json"
        if year == 2026:
            if name in files: files[name].update(extra)
            continue
        if bldg is None: continue
        files[name] = {"source_http_request": {"method": "GET", "url": url}, "request_identifier": pid, "tax_year": int(year),
                       "property_market_value_amount": money(market), "property_assessed_value_amount": money(assessed),
                       "property_land_amount": money(land), "property_building_amount": money(bldg),
                       "monthly_tax_amount": None, "period_start_date": None, "period_end_date": None, **extra}
        rn = f"relationship_property_has_tax_{year}.json"
        files[rn] = {"from": link("property.json"), "to": link(name)}
        rel.setdefault("property_has_tax", []).append(link(rn))
    # --- 2026 exemptions per taxing unit (match the v0.4 jurisdiction files by name)
    jur = {files[k]["jurisdiction_name"]: k for k in files if k.startswith("tax_jurisdiction_") and files[k].get("jurisdiction_name")}
    ex_links = []
    for i, (_, unit, code, amt, unit_taxable) in enumerate(sorted(d.get("ex", []), key=lambda r: (r[1] or "", r[2] or "")), start=1):
        et = EX_TYPE.get(s(code))
        if not et or not amt or amt <= 0 or unit not in jur: continue
        en = f"tax_exemption_{i}.json"
        files[en] = {**base, "exemption_type": et, "exemption_value": float(amt), "tax_year": 2026,
                     **({"taxable_value_amount": float(unit_taxable)} if unit_taxable is not None else {})}
        rn = f"relationship_{jur[unit][:-5]}_has_tax_exemption_{i}.json"
        files[rn] = {"from": link(jur[unit]), "to": link(en)}; ex_links.append(link(rn))
    if ex_links: rel["tax_jurisdiction_has_tax_exemption"] = ex_links
    # --- mailing addresses for emitted owners (replay v0.4 owner parsing order)
    mail = {r[1]: r for r in d.get("mail", [])}
    pi = ci = 0; pm, cm = [], []
    for o in rec.get("owners") or []:
        kind, val = v04.parse_owner(o.get("name"), [])
        n_people = len(val) if kind == "persons" else 0
        m = mail.get(s(o.get("ownerID")))
        addr = None
        if m:
            lines = [s(x) for x in (m[8], m[9], m[10]) if s(x)]
            if lines: addr = ", ".join(lines)
            elif s(m[2]): addr = ", ".join(x for x in [s(m[2]) + (" " + s(m[3]) if s(m[3]) else ""), s(m[4]), " ".join(x for x in [s(m[5]), s(m[6])] if x)] if x)
        if kind == "company":
            ci += 1
            if addr and f"company_{ci}.json" in files:
                an = f"mailing_address_company_{ci}.json"; files[an] = {**base, "unnormalized_address": addr}
                rn = f"relationship_company_{ci}_has_mailing_address.json"; files[rn] = {"from": link(f"company_{ci}.json"), "to": link(an)}; cm.append(link(rn))
        elif kind == "persons":
            for _ in range(n_people):
                pi += 1
                if addr and f"person_{pi}.json" in files:
                    an = f"mailing_address_person_{pi}.json"; files[an] = {**base, "unnormalized_address": addr}
                    rn = f"relationship_person_{pi}_has_mailing_address.json"; files[rn] = {"from": link(f"person_{pi}.json"), "to": link(an)}; pm.append(link(rn))
    if pm: rel["person_has_mailing_address"] = pm
    if cm: rel["company_has_mailing_address"] = cm
    # --- structure / utility / layout from the main residential improvement's details & features
    feats = defaultdict(set)
    for (_, det, fname, fcode) in d.get("feat", []): feats[fname].add(s(fcode))
    walls = {WALL.get(s(r[3]).upper()) for r in d.get("imp", [])} - {None}
    if "structure.json" in files:
        st = files["structure.json"]
        if len(walls) == 1: st["exterior_wall_material_primary"] = walls.pop()
        f = {FOUND.get(x) for x in feats.get("Foundation", ())} - {None}
        if len(f) == 1: st["foundation_type"] = f.pop()
        rf = {ROOF.get(x) for x in feats.get("Roof Covering", ())}
        if len(feats.get("Roof Covering", ())) == 1 and None not in rf: st["roof_covering_material"] = rf.pop()
        if feats.get("Heating/Cooling") == {"CHCA"}:
            files["utility.json"] = {**base, "heating_system_type": "Central", "cooling_system_type": "CentralAir", **{k: None for k in UTIL_NULLS}}
            files["relationship_property_has_utility.json"] = {"from": link("property.json"), "to": link("utility.json")}
            rel["property_has_utility"] = link("relationship_property_has_utility.json")
    lay = []
    def add_layout(space, idx, size=None):
        n = f"layout_{len(lay) + 1}.json"
        files[n] = {**base, "space_type": space, "space_type_index": str(idx), "size_square_feet": size,
                    "is_finished": space in ("Bedroom", "Full Bathroom", "Half Bathroom / Powder Room"),
                    "is_exterior": space in ("Outdoor Pool", "Open Porch", "Patio", "Deck", "Gazebo", "Carport", "Hot Tub / Spa Area"),
                    **{k: None for k in LAYOUT_NULLS}}
        rn = f"relationship_property_has_layout_{len(lay) + 1}.json"; files[rn] = {"from": link("property.json"), "to": link(n)}; lay.append(link(rn))
    beds = [intval(x) for x in feats.get("Bedrooms", ()) if re.fullmatch(r"\d+", x)]
    baths = [num(x) for x in feats.get("Plumbing", ()) if re.fullmatch(r"\d+(\.5)?", x)]
    if len(beds) == 1 and 0 < beds[0] <= 12:
        for k in range(beds[0]): add_layout("Bedroom", k + 1)
    if len(baths) == 1 and 0 < baths[0] <= 12:
        full, half = int(baths[0]), (1 if baths[0] % 1 else 0)
        for k in range(full): add_layout("Full Bathroom", k + 1)
        for k in range(half): add_layout("Half Bathroom / Powder Room", k + 1)
    cnt = Counter()
    for (_, imp, det, dtype, area) in d.get("det", []):
        sp = LAYOUT_DETAIL.get(s(dtype))
        if not sp: continue
        cnt[sp] += 1; a = intval(area)
        add_layout(sp, cnt[sp], a if a and a > 0 else None)
    if lay: rel["property_has_layout"] = lay
    # --- polygon geometry (separate entity; DCAD GIS source)
    for (_, pj, url) in d.get("poly", [])[:1]:
        ring = json.loads(pj) if pj else None
        if ring and len(ring) >= 3 and "parcel.json" in files:
            files["geometry_polygon.json"] = {"source_http_request": {"method": "GET", "url": url}, "request_identifier": pid, "polygon": ring}
            files["relationship_parcel_has_geometry_polygon.json"] = {"from": link("parcel.json"), "to": link("geometry_polygon.json")}
            rel.setdefault("parcel_has_geometry", []).append(link("relationship_parcel_has_geometry_polygon.json"))
    # --- v0.5.1: jurisdictions + exemptions for each roll year that produced a tax entity (same roll ZIP request)
    byyear = defaultdict(list)
    for r in d.get("units", []): byyear[r[1]].append(r)
    tj_links = list(rel.get("tax_has_tax_jurisdiction", [])); ex_links = list(rel.get("tax_jurisdiction_has_tax_exemption", []))
    for year, units in sorted(byyear.items()):
        tname = f"tax_{year}.json"
        if tname not in files or year == 2026: continue
        k = 0
        for (_, _, code, uname, utype, taxable, hs, ov65, dp, dv, url) in units:
            if s(utype) == "Appraisal District" or not s(uname): continue
            k += 1; jt = v04.JURISDICTION_TYPES.get(s(utype))
            jn = f"tax_jurisdiction_{year}_{k}.json"
            files[jn] = {"source_http_request": {"method": "GET", "url": url}, "request_identifier": pid,
                         "jurisdiction_name": s(uname), "jurisdiction_type": jt}
            rn = f"relationship_tax_{year}_has_tax_jurisdiction_{year}_{k}.json"
            files[rn] = {"from": link(tname), "to": link(jn)}; tj_links.append(link(rn))
            for col_i, (col, et) in enumerate(LEG_EX):
                amt = (hs, ov65, dp, dv)[col_i]
                if not amt or amt <= 0: continue
                en = f"tax_exemption_{year}_{k}_{col_i}.json"
                files[en] = {"source_http_request": {"method": "GET", "url": url}, "request_identifier": pid, "exemption_type": et,
                             "exemption_value": float(amt), "tax_year": int(year),
                             **({"taxable_value_amount": float(taxable)} if taxable is not None else {})}
                rn2 = f"relationship_tax_jurisdiction_{year}_{k}_has_tax_exemption_{year}_{k}_{col_i}.json"
                files[rn2] = {"from": link(jn), "to": link(en)}; ex_links.append(link(rn2))
    if tj_links: rel["tax_has_tax_jurisdiction"] = tj_links
    if ex_links: rel["tax_jurisdiction_has_tax_exemption"] = ex_links
    # --- v0.5.1: septic from a county OSSF permit point inside the parcel (separate utility entity, county GIS provenance)
    oss = d.get("ossf", [])
    if oss:
        if "utility.json" in files:
            warnings.append("OSSF permit on parcel but DCAD utility already emitted; septic not merged (different source)")
        else:
            files["utility.json"] = {"source_http_request": get_req(oss[0][2]), "request_identifier": pid,
                                     "sewer_type": "Septic", "heating_system_type": None, "cooling_system_type": None,
                                     **{k: None for k in UTIL_NULLS if k != "sewer_type"}}
            files["relationship_property_has_utility.json"] = {"from": link("property.json"), "to": link("utility.json")}
            rel["property_has_utility"] = link("relationship_property_has_utility.json")
    # --- v0.5.1: number_of_units_type (exact count 1-4 from the same DCAD field as number_of_units)
    nu = files["property.json"].get("number_of_units")
    if nu in UNITS_TYPE: files["property.json"]["number_of_units_type"] = UNITS_TYPE[nu]
    # --- FEMA flood (only when one zone at the parcel point)
    for (_, zone, sfha, ver, zreq, panel, eff, cid) in d.get("flood", [])[:1]:
        if zone:
            u = urllib.parse.urlsplit(zreq)
            mvq = {k: [v] for k, v in urllib.parse.parse_qsl(u.query, keep_blank_values=True)}
            req = {"method": "GET", "url": urllib.parse.urlunsplit((u.scheme, u.netloc, u.path, "", "")), "multiValueQueryString": mvq}
            files["flood_storm_information.json"] = {"source_http_request": req, "request_identifier": pid,
                "flood_zone": zone, "flood_insurance_required": bool(sfha), "map_version": ver, "panel_number": panel,
                "effective_date": eff, "community_id": cid, "evacuation_zone": None,
                "fema_search_url": "https://msc.fema.gov/portal/search#searchresultsanchor"}
            files["relationship_property_has_flood_storm_information.json"] = {"from": link("property.json"), "to": link("flood_storm_information.json")}
            rel["property_has_flood_storm_information"] = link("relationship_property_has_flood_storm_information.json")

def records(zp):
    z = zipfile.ZipFile(zp); m = max(z.infolist(), key=lambda i: i.file_size); buf = None
    with z.open(m) as raw:
        for line in io.TextIOWrapper(raw, encoding="utf-8"):
            if line.startswith(" {"): buf = ["{"]; continue
            if buf is None: continue
            if line.startswith(" }"):
                buf.append("}"); txt = "".join(buf); buf = None
                yield txt; continue
            buf.append(line)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("zip"); ap.add_argument("tables"); ap.add_argument("out")
    ap.add_argument("--pids"); ap.add_argument("--limit", type=int); a = ap.parse_args()
    want = set(open(a.pids).read().split()) if a.pids else None
    with urllib.request.urlopen(v04.MANIFEST_URL, timeout=60) as r: manifest = json.load(r)
    D = load(a.tables, want); print("loaded", len(D), flush=True)
    os.makedirs(os.path.join(a.out, "group"), exist_ok=True); stats = Counter()
    with open(os.path.join(a.out, "results.jsonl"), "w") as res:
        for txt in records(a.zip):
            rec = json.loads(txt)
            if rec.get("propType") != "R": continue
            pid = s(rec.get("pID"))
            if want is not None and pid not in want: continue
            stats["read"] += 1
            row = {"pID": pid, "transformVersion": TRANSFORM_VERSION}
            try:
                files, warnings, meta = v04.transform(rec, manifest)
                if files is None:
                    row.update({"status": meta}); stats[meta] += 1
                else:
                    augment(rec, files, warnings, D.get(pid, {}), manifest)
                    buf = io.BytesIO()
                    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
                        for name in sorted(files): z.writestr(f"data/{name}", json.dumps(files[name], indent=2) + "\n")
                    open(os.path.join(a.out, "group", f"{pid}.zip"), "wb").write(buf.getvalue())
                    for k in files: stats["file:" + re.sub(r"_?\d+", "", k.split(".")[0])] += 1
                    row.update({"status": "transformed", "zipSha256": hashlib.sha256(buf.getvalue()).hexdigest()}); stats["transformed"] += 1
            except Exception as e:
                row.update({"status": "error", "error": repr(e)}); stats["error"] += 1
            res.write(json.dumps(row) + "\n")
            if a.limit and stats["read"] >= a.limit: break
            if want is not None and stats["read"] >= len(want): break
    json.dump({"transformVersion": TRANSFORM_VERSION, **stats}, open(os.path.join(a.out, "summary.json"), "w"), indent=1); print(json.dumps(stats))

if __name__ == "__main__":
    main()
