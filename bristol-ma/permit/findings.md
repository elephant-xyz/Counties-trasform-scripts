# bristol-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## bristol-ma-attleboro-permiteyes

- Source: Town of Attleboro PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/attleboro/ajax/getpublichome.php`
- Script: `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-attleboro-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 15 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-1265: linked to parcel M_211105_852195 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - G-26-0345: linked to parcel M_218595_858286 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - R-26-2084: linked to parcel M_217096_850973 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=16); layer and id from county-scripts bristol-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 16
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-2)
- Fixture: `fixtures/bristol-ma-attleboro-permiteyes/`

## bristol-ma-easton-permiteyes

- Source: Town of Easton PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/easton/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-easton-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 17 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0628: linked to parcel M_230551_863692 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - G-26-0285: linked to parcel M_232461_866212 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - R-26-1147: linked to parcel M_236018_862536 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=88); layer and id from county-scripts bristol-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 88
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-2)
- Fixture: `fixtures/bristol-ma-easton-permiteyes/`

## bristol-ma-fairhaven-permiteyes

- Source: Town of Fairhaven PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/fairhaven/ajax/getpublichome.php`
- Script: `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-fairhaven-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 10 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0481: unlinked: the permit names no parcel number (address 62 CENTER STREET, FAIRHAVEN, MA)
  - R-26-0869: unlinked: the permit names no parcel number (address 5 EDDY STREET, FAIRHAVEN, MA)
  - R-26-0870: unlinked: the permit names no parcel number (address 108 PLEASANT STREET, FAIRHAVEN, MA)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=94); layer and id from county-scripts bristol-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 94
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-2)
- Fixture: `fixtures/bristol-ma-fairhaven-permiteyes/`

## bristol-ma-taunton-permiteyes

- Source: Town of Taunton PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/taunton/ajax/getpublicview.php`
- Script: `elephant-xyz/county-scripts#104 bristol-ma/permit/bristol-ma-taunton-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 15 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - EP-2027-0443: unlinked: the permit names no parcel number (address 103 SUMMER STREET, TAUNTON, MA)
  - GP-2027-0682: linked to parcel F_769078_2788358 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - PP-2027-0681: linked to parcel F_761546_2809886 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=293); layer and id from county-scripts bristol-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 293
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-2)
- Fixture: `fixtures/bristol-ma-taunton-permiteyes/`
