# barnstable-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## barnstable-ma-falmouth-permiteyes

- Source: Town of Falmouth PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/falmouth/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 barnstable-ma/permit/barnstable-ma-falmouth-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 58 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-2098: linked to parcel F_893527_2685232 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - G-26-2746: linked to parcel F_913768_2671723 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - P-26-2748: linked to parcel F_918166_2689226 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=96); layer and id from county-scripts barnstable-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 96
- Source parcel: The source's own map-block-lot is not the county parcel id (county-scripts barnstable-ma/county.js: MassGIS LOC_ID, /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/), so it is not used for the link; the permit is linked only by a single exact site-address match (parcelLookup).
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-2)
- Fixture: `fixtures/barnstable-ma-falmouth-permiteyes/`

## barnstable-ma-mashpee-permiteyes

- Source: Town of Mashpee PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/mashpee/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 barnstable-ma/permit/barnstable-ma-mashpee-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 8 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - G-26-1384: linked to parcel F_932295_2667235 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - G-26-1386: linked to parcel F_936515_2674307 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - P-26-1387: linked to parcel F_939080_2702877 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=172); layer and id from county-scripts barnstable-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 172
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-2)
- Fixture: `fixtures/barnstable-ma-mashpee-permiteyes/`

## barnstable-ma-sandwich-permiteyes

- Source: Town of Sandwich PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/sandwich/ajax/getpublichome.php`
- Script: `elephant-xyz/county-scripts#104 barnstable-ma/permit/barnstable-ma-sandwich-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 11 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - D-26-0016: linked to parcel F_924062_2750153 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - G-26-0508: linked to parcel F_940903_2731239 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - P-26-0424: linked to parcel F_927040_2736755 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=261); layer and id from county-scripts barnstable-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 261
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-2)
- Fixture: `fixtures/barnstable-ma-sandwich-permiteyes/`
