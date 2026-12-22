# dupage-il permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## dupage-il-naperville-arcgis

- Source: City of Naperville Building Permits layer (arcgis), endpoint `https://services1.arcgis.com/rXJ6QApc2sOtl1Pd/arcgis/rest/services/Building_Permits_View/FeatureServer/0/query/query`
- Script: `elephant-xyz/county-scripts#104 dupage-il/permit/dupage-il-naperville-arcgis.js`
- Prepare: prepared, 3/3 saved, 7 requests; last list window 2026-11-10 to 2026-12-09: 576 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - COMM-0096-2026: unlinked: source parcel 08183240270000 is not in the county format /^[0-9]{10,12}$/ (address 20 E JEFFERSON AV UNIT UP, NAPERVILLE, IL 60540: address matches no parcel); source parcel 08183240270000 is not in the county format /^[0-9]{10,12}$/
  - COMM-0203-2026: unlinked: source parcel 07153020220000 is not in the county format /^[0-9]{10,12}$/ (address 1955 GLACIER PARK AV, NAPERVILLE, IL 60540: address matches no parcel); source parcel 07153020220000 is not in the county format /^[0-9]{10,12}$/
  - COMM-0239-2026: unlinked: source parcel 07141000260000 is not in the county format /^[0-9]{10,12}$/ (address 1555 NORTH AURORA RD, NAPERVILLE, IL 60563: address matches no parcel); source parcel 07141000260000 is not in the county format /^[0-9]{10,12}$/
- Address link: `parcelLookup` https://gis.dupageco.org/arcgis/rest/services/DuPage_County_IL/ParcelsWithRealEstateCC/FeatureServer/0/query (PIN by exact PROPADDRL1); layer and id from county-scripts dupage-il/county.js (DuPage ParcelsWithRealEstateCC layer 0, idField PIN)
- Fixture: `fixtures/dupage-il-naperville-arcgis/`
