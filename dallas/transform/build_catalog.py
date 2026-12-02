"""Merge the four permit-track YAMLs and county facts into docs/dallas-sources.yaml
(the readiness catalog), normalising fields the readiness validator reads."""
import os
import yaml, glob, json, sys
WD = os.environ["DALLAS_WORKDIR"]
facts = json.load(open(f"{WD}/docs/parcel-facts.json"))

rows = []
for f in sorted(glob.glob(f"{WD}/discovery/permits-track*.yaml")):
    d = yaml.safe_load(open(f))
    rows += d if isinstance(d, list) else d["jurisdictions"]

KIND_FIX = {
    # key -> (portal_kind, historical_records) where a track's free text needs a clean value
    "dallas-county-unincorporated": ("published-reports", True),
    "glenn-heights": ("project-list", False),
    "lewisville": ("historical-search", True),
    "richardson": ("published-reports", True),
    "highland-park": ("historical-search", True),
    "garland": ("application-intake", False),
    "sachse": ("historical-search", True),
    "wylie": ("application-intake", False),
    "sunnyvale": ("historical-search", True),
    "grapevine": ("historical-search", True),
    "mesquite": ("historical-search", True),
    "rowlett": ("historical-search", True),
    "university-park": ("historical-search", True),
    "ferris": ("historical-search", True),
    "wilmer": ("historical-search", True),
    "ovilla": ("application-intake", False),
    "hutchins": ("none", False),
}
out = []
for r in rows:
    k = r["key"]
    e = dict(r)
    if k in KIND_FIX:
        e["portal_kind"], e["historical_records"] = KIND_FIX[k]
    else:
        e["portal_kind"] = str(e.get("portal_kind") or "").split(" ")[0]
        e["historical_records"] = bool(e.get("historical_records") is True or str(e.get("historical_records")).lower() == "true")
    out.append(e)

out.insert(0, {
    "jurisdiction": "City of Dallas", "key": "dallas", "in_dallas_county": True,
    "status": "supported", "vendor": "Socrata (Dallas OpenData)", "portal_kind": "historical-search",
    "portal": "https://www.dallasopendata.com/d/e7gq-4sah", "bulk_portal": "https://www.dallasopendata.com/resource/e7gq-4sah.json",
    "historical_records": True, "anonymous_access": True, "adapter": "socrata",
    "implementation_status": "published-on-atlas (PR 161/163); delta raw-captured",
    "reported_count": facts["dallas_permits"]["source_rows"],
    "published_count": 314191,
    "delta": facts["dallas_permits"]["delta"],
    "date_range": {"first": "2018-01-01", "last": "2026-11-25"},
    "location_fields": "street_address + zip_code (exact join to DCAD situs)",
    "license_number_printed": False,
    "known_exclusions": "dataset starts 2018-01-01; ~21% of rows do not join exactly to a DCAD situs address",
    "capture_dir": f"{WD}/captures/permits/dallas-city-delta",
})

cat = {
    "county": "Dallas", "state": "TX", "slug": "dallas", "fips": "48113",
    "snapshot_time": facts["snapshot_time"],
    "required_history_boundary": "DCAD certified rolls 2022-2026 + current; permits per jurisdiction as published",
    "parcel": facts["parcel"],
    "appraisal": facts["appraisal"],
    "tax_office": facts["tax_office"],
    "sales": facts["sales"],
    "permits": {
        "expected_jurisdiction_count": len(out),
        "expected_jurisdictions_basis": "31 DCAD PROPERTY_CITY municipalities + NO TOWN (unincorporated) + DFW Airport delegated authority",
        "assumes_unified_countywide_history": False,
        "jurisdictions": out,
    },
    "destination": {"writes_in_scope": False, "reason": "stage 1 local only: no Query DB / Persist load, no upload, no Atlas PR"},
    "publication": {"in_scope": False, "registry": "atlas", "county_page": "counties/TX/dallas.json",
                     "data_groups": ["county", "property_improvement"]},
}
yaml.safe_dump(cat, open(f"{WD}/docs/dallas-sources.yaml", "w"), sort_keys=False, width=200, allow_unicode=True)
print(len(out), "jurisdictions")
