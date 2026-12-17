# cook-il permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## cook-il-arlington-heights-energov

- Source: Village of Arlington Heights Civic Access (EnerGov) (energov), endpoint `https://vilofarlingtonheightsil-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 cook-il/permit/cook-il-arlington-heights-energov.js`
- Prepare: prepared, 3/3 saved, 10 requests; last list window 2026-12-09 to 2026-12-09: 17 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - BLDF2026-00382: linked to parcel 03302010340000 (source parcel number)
  - FIREC2026-00136: linked to parcel 08162010230000 (source parcel number)
  - PLM2026-00559: linked to parcel 03291070340000 (source parcel number)
- Parcel id format: linked ids match county.js PIN14 /^[0-9]{14,16}$/ (port/county-lane-3-1)
- Fixture: `fixtures/cook-il-arlington-heights-energov/`

## cook-il-assessor-permits-socrata

- Source: Cook County Assessor - Permits (socrata), endpoint `https://datacatalog.cookcountyil.gov/resource/6yjf-dfxs.json`
- Script: `elephant-xyz/county-scripts#104 cook-il/permit/cook-il-assessor-permits-socrata.js`
- Prepare: blocked, 0/3 saved, 61 requests; last list window 2026-11-10 to 2026-12-09: 1 rows
- Result: recorded. One permit issued in the 30 days to 2026-12-09; the 365-day list window pages 10 ids per request and spent the 60-request test budget. Not tested further.

## cook-il-chicago-socrata

- Source: City of Chicago Building Permits (socrata), endpoint `https://data.cityofchicago.org/resource/ydr8-5enu.json`
- Script: `elephant-xyz/county-scripts#104 cook-il/permit/cook-il-chicago-socrata.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 141 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 101075336: linked to parcel 26321130200000 (unique exact address in https://gis.cookcountyil.gov/traditional/rest/services/CookViewer3Parcels/MapServer/0/query)
  - 101080169: unlinked: the permit names no parcel number (address 147 W 47TH ST, IL)
  - 101081157: linked to parcel 13292080030000 (unique exact address in https://gis.cookcountyil.gov/traditional/rest/services/CookViewer3Parcels/MapServer/0/query)
- Address link: `parcelLookup` https://gis.cookcountyil.gov/traditional/rest/services/CookViewer3Parcels/MapServer/0/query (PIN14 by exact street_address, where CITYNAME='CHICAGO'); layer and id from county-scripts cook-il/county.js (Cook County CookViewer3Parcels layer 0, idField PIN14)
- Parcel id format: linked ids match county.js PIN14 /^[0-9]{14,16}$/ (port/county-lane-3-1)
- Fixture: `fixtures/cook-il-chicago-socrata/`
