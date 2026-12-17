# washtenaw-mi permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## washtenaw-mi-ann-arbor-a2trak

- Source: City of Ann Arbor A2Trak permit archive (a2trak), endpoint `https://secure.a2gov.org/A2Trak/api/Permit/GetPermits`
- Script: `elephant-xyz/county-scripts#97 washtenaw-mi/permit/washtenaw-mi-ann-arbor-a2trak.js`
- Prepare: prepared, 3/3 permits saved, 5 requests; last list window seed-driven: 4 seed rows
- Result: passed: 10 permit groups validated from 3 seeds (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC21-2614: linked to parcel 09-09-32-223-003 (seed: https://a2maps.a2gov.org/a2arcgis/rest/services/AVLDynamic/MapServer/3)
  - MECH21-2344: linked to parcel 09-09-32-223-003 (seed: https://a2maps.a2gov.org/a2arcgis/rest/services/AVLDynamic/MapServer/3)
  - BLDG16-0071: linked to parcel 09-09-32-223-003 (seed: https://a2maps.a2gov.org/a2arcgis/rest/services/AVLDynamic/MapServer/3)
  - ELEC15-1106: linked to parcel 09-09-32-223-003 (seed: https://a2maps.a2gov.org/a2arcgis/rest/services/AVLDynamic/MapServer/3)
  - PB010018: linked to parcel 09-08-24-407-042 (seed: https://a2maps.a2gov.org/a2arcgis/rest/services/AVLDynamic/MapServer/3)
  - PB010092: linked to parcel 09-08-24-407-042 (seed: https://a2maps.a2gov.org/a2arcgis/rest/services/AVLDynamic/MapServer/3)
  - ZCOM16-0250: linked to parcel 09-09-20-303-017 (seed: https://a2maps.a2gov.org/a2arcgis/rest/services/AVLDynamic/MapServer/3)
  - PLUM15-0659: linked to parcel 09-09-20-303-017 (seed: https://a2maps.a2gov.org/a2arcgis/rest/services/AVLDynamic/MapServer/3)
  - ROW08-3959: linked to parcel 09-09-20-303-017 (seed: https://a2maps.a2gov.org/a2arcgis/rest/services/AVLDynamic/MapServer/3)
  - PB021948: linked to parcel 09-09-20-303-017 (seed: https://a2maps.a2gov.org/a2arcgis/rest/services/AVLDynamic/MapServer/3)
- Seeds (not committed): built 2026-12-16 from the City of Ann Arbor parcel layer https://a2maps.a2gov.org/a2arcgis/rest/services/AVLDynamic/MapServer/3 (the Washtenaw County parcel service answers 403): query `yearbuilt>=2023 AND PRPANUMB IS NOT NULL` ordered by yearbuilt, parcel = PIN, seed = PRPANUMB + PRPADIR + PRPASTRT. 4 tried, 3 with permits (1305 PRESCOTT AVE, 677 DELLWOOD, 812 GOTT); rental registrations (Type RENTAL) are not improvements and are skipped; at most 5 newest permits per address.

## washtenaw-mi-ann-arbor-stream

- Source: City of Ann Arbor STREAM (energov), endpoint `https://stream.a2gov.org/energov_prod/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#97 washtenaw-mi/permit/washtenaw-mi-ann-arbor-stream.js`
- Prepare: prepared, 3/3 permits saved, 14 requests; last list window 2026-12-11 to 2026-12-17: 189 rows
- Result: passed: 3 permit groups validated/3 (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - PLUMR26-1986: linked to parcel 09-12-03-210-008 (source parcel number)
  - ROW26-1158: linked to parcel 09-09-14-302-058 (source parcel number)
  - ROW26-1199: linked to parcel 09-09-34-404-004 (source parcel number)
- Fixture: `fixtures/washtenaw-mi-ann-arbor-stream/`
