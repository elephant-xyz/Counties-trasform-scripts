# st-johns-fl permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## st-johns-fl-county-wats

- Source: St. Johns County WATS Permit Search (wats), endpoint `https://webapp.sjcfl.us/WATSWebX/Permit/APermitEL.aspx`
- Script: `elephant-xyz/county-scripts#108 st-johns-fl/permit/st-johns-fl-county-wats.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 199 rows
- Result: passed_partial: 1/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 22607827: unlinked: the permit names no parcel number (address 124 RIVER PLANTATION RD N, SAINT AUGUSTINE, FL 32092)
  - 32605005: linked to parcel 0103621990 (unique exact address in https://services9.arcgis.com/Gh9awoU677aKree0/arcgis/rest/services/Florida_Statewide_Cadastral/FeatureServer/0/query)
  - 42612195: unlinked: the permit names no parcel number (address 832 PUTTERS GREEN WAY N, SAINT JOHNS, FL 32259)
- Address link: `parcelLookup` https://services9.arcgis.com/Gh9awoU677aKree0/arcgis/rest/services/Florida_Statewide_Cadastral/FeatureServer/0/query (PARCEL_ID by exact PHY_ADDR1, where CO_NO=65); layer and id from county-scripts st-johns-fl/county.js (Florida statewide cadastral, CO_NO=65, idField PARCEL_ID)
- Source parcel: The printed parcel number (e.g. 016941-0090) is not in the format county-scripts st-johns-fl/county.js reads (PARCEL_ID, /^[0-9]{10}$/); no id is composed from it, so it is not used for the link.
- Parcel id format: linked ids match county.js PARCEL_ID /^[0-9]{10}$/ (oracle/lane5-county-source-ventura-ca)
- Fixture: `fixtures/st-johns-fl-county-wats/`
