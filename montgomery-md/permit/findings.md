# montgomery-md permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## montgomery-md-commercial-socrata

- Source: Montgomery County Commercial Building Permits (Socrata) (socrata), endpoint `https://data.montgomerycountymd.gov/resource/i26v-w6bd.json`
- Script: `elephant-xyz/county-scripts#100 montgomery-md/permit/montgomery-md-commercial-socrata.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 23 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 1166195: unlinked: the permit names no parcel number (address 2180 INDUSTRIAL PKWY, SILVER SPRING, MD 20904); county parcel layer lookup: address matches no parcel
  - 1167043: unlinked: the permit names no parcel number (address 5600 WISCONSIN AVE, CHEVY CHASE, MD 20815); county parcel layer lookup: address matches 159 parcels
  - 1169248: unlinked: the permit names no parcel number (address 4450 SOUTH PARK AVE, CHEVY CHASE, MD 20815); county parcel layer lookup: address matches no parcel
- Fixture: `fixtures/montgomery-md-commercial-socrata/`

## montgomery-md-residential-socrata

- Source: Montgomery County Residential Building Permits (Socrata) (socrata), endpoint `https://data.montgomerycountymd.gov/resource/m88u-pqki.json`
- Script: `elephant-xyz/county-scripts#100 montgomery-md/permit/montgomery-md-residential-socrata.js`
- Prepare: prepared, 3/3 permits saved, 6 requests; last list window 2026-12-11 to 2026-12-17: 79 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 1128345: linked to parcel 160400123830 (unique exact address in https://mdgeodata.md.gov/imap/rest/services/PlanningCadastre/MD_PropertyData/MapServer/0/query)
  - 1136330: linked to parcel 160801486037 (unique exact address in https://mdgeodata.md.gov/imap/rest/services/PlanningCadastre/MD_PropertyData/MapServer/0/query)
  - 1171086: linked to parcel 161301019243 (unique exact address in https://mdgeodata.md.gov/imap/rest/services/PlanningCadastre/MD_PropertyData/MapServer/0/query)
- Fixture: `fixtures/montgomery-md-residential-socrata/`
