# plymouth-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## plymouth-ma-hingham-permiteyes

- Source: Town of Hingham PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/hingham/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 plymouth-ma/permit/plymouth-ma-hingham-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 23 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - G-26-0415: linked to parcel F_829061_2917207 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - P-26-0579: linked to parcel F_829061_2917207 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - SH-26-0136: linked to parcel F_827485_2911609 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=131); layer and id from county-scripts plymouth-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 131
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/plymouth-ma-hingham-permiteyes/`

## plymouth-ma-rockland-permiteyes

- Source: Town of Rockland PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/rockland/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 plymouth-ma/permit/plymouth-ma-rockland-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 7 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0398: linked to parcel M_246964_875247 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - E-26-0401: linked to parcel M_247769_874988 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - REP-26-0755: linked to parcel M_246964_875247 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=251); layer and id from county-scripts plymouth-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 251
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/plymouth-ma-rockland-permiteyes/`
