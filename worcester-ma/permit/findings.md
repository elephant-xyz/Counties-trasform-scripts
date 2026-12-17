# worcester-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## worcester-ma-worcester-arcgis

- Source: City of Worcester Building Permits layer (arcgis), endpoint `https://services1.arcgis.com/j8dqo2DJE7mVUBU1/arcgis/rest/services/Building_Permits/FeatureServer/0/query/query`
- Script: `elephant-xyz/county-scripts#104 worcester-ma/permit/worcester-ma-worcester-arcgis.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 14 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - B-26-4261: unlinked: the permit names no parcel number (address 47 North St Worcester MA 01605, MA)
  - B-26-4313: unlinked: the permit names no parcel number (address 23 Dix St Worcester MA 01609, MA)
  - B-26-4397: unlinked: the permit names no parcel number (address 38 Etre Dr Worcester MA 01604, MA)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=348); layer and id from county-scripts worcester-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 348
- Source parcel: The source's own map-block-lot is not the county parcel id (county-scripts worcester-ma/county.js: MassGIS LOC_ID, /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/), so it is not used for the link; the permit is linked only by a single exact site-address match (parcelLookup).
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/worcester-ma-worcester-arcgis/`
