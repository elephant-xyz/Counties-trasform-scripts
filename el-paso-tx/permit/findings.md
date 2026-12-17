# el-paso-tx permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## el-paso-tx-el-paso-gis-new-commercial

- Source: City of El Paso NewCommercial permits layer (arcgis), endpoint `https://gis.elpasotexas.gov/arcgis/rest/services/Planning/NewCommercial/FeatureServer/0/query/query`
- Script: `elephant-xyz/county-scripts#104 el-paso-tx/permit/el-paso-tx-el-paso-gis-new-commercial.js`
- Prepare: prepared, 3/3 saved, 8 requests; last list window 2025-12-10 to 2026-12-09: 419 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BCAD24-00060: unlinked: the permit names no parcel number (address 1310 ZARAGOZA, TX)
  - BCAD25-00020: unlinked: the permit names no parcel number (address 2231 ARIZONA, TX)
  - BCAD25-00025: unlinked: the permit names no parcel number (address 919 HUNTER, TX)
- Address link: `parcelLookup` https://gis.elpasotexas.gov/arcgis/rest/services/EPParcels/MapServer/0/query (PropID by exact LOCADDRESS); layer and id from county-scripts el-paso-tx/county.js (City of El Paso EPParcels layer 0, idField PropID)
- Fixture: `fixtures/el-paso-tx-el-paso-gis-new-commercial/`

## el-paso-tx-el-paso-gis-new-residential

- Source: City of El Paso NewResidential permits layer (arcgis), endpoint `https://gis.elpasotexas.gov/arcgis/rest/services/Planning/NewResidential/FeatureServer/1/query/query`
- Script: `elephant-xyz/county-scripts#104 el-paso-tx/permit/el-paso-tx-el-paso-gis-new-residential.js`
- Prepare: prepared, 3/3 saved, 8 requests; last list window 2025-12-10 to 2026-12-09: 418 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BRNN24-00166: unlinked: the permit names no parcel number (address 5240 RIDGE, TX)
  - BRNN24-00203: unlinked: the permit names no parcel number (address 5957 RUIDOSO DOWNS, TX)
  - BRNN24-00350: unlinked: the permit names no parcel number (address 8172 LOWD, TX)
- Address link: `parcelLookup` https://gis.elpasotexas.gov/arcgis/rest/services/EPParcels/MapServer/0/query (PropID by exact LOCADDRESS); layer and id from county-scripts el-paso-tx/county.js (City of El Paso EPParcels layer 0, idField PropID)
- Fixture: `fixtures/el-paso-tx-el-paso-gis-new-residential/`
