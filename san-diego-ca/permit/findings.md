# san-diego-ca permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## san-diego-ca-county-accela

- Source: San Diego County Accela Citizen Access (LUEG-PDS) (accela), endpoint `https://publicservices.sandiegocounty.gov/CitizenAccess/Cap/CapDetail.aspx`
- Script: `elephant-xyz/county-scripts#102 san-diego-ca/permit/san-diego-ca-county-accela.js`
- Prepare: prepared, 3/3 saved, 8 requests; last list window 2026-12-09 to 2026-12-09: 81 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - PDS2026-ENFCOM-005349: unlinked: parcel 504-371-70-00 but no site address for the Seed
  - PDS2026-RESALT-008913: unlinked: parcel 125-242-37-00 but no site address for the Seed
  - PDS2026-RESALT-008914: unlinked: parcel 241-140-10-00 but no site address for the Seed
- Fixture: `fixtures/san-diego-ca-county-accela/`

## san-diego-ca-county-socrata

- Source: San Diego County PDS Building Permits (open data) (socrata), endpoint `https://data.sandiegocounty.gov/resource/red2-qccu.json`
- Script: `elephant-xyz/county-scripts#102 san-diego-ca/permit/san-diego-ca-county-socrata.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 7 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - PDS2025-RESALT-007190: linked to parcel 5022011100 (source parcel number (printed 502-201-11-00, county format via parcelPattern))
  - PDS2026-COMACC-000032: linked to parcel 6480710600 (source parcel number (printed 648-071-06-00, county format via parcelPattern))
  - PDS2026-COMALT-000435: linked to parcel 1055409800 (source parcel number (printed 105-540-98-00, county format via parcelPattern))
- Link: The SANDAG parcel layer county.js reads has no single site-address field, so no exact-address lookup.
- Parcel id format: linked ids match county.js apn /^\d{10}$/ (feat/parcel-packages)
- Fixture: `fixtures/san-diego-ca-county-socrata/`

## san-diego-ca-san-diego-csv

- Source: City of San Diego Development Permits (Approvals Issued, yearly CSV) (files), endpoint `https://data.sandiego.gov/datasets/development-permits/`
- Script: `elephant-xyz/county-scripts#117 san-diego-ca/permit/san-diego-ca-san-diego-csv.js`
- Prepare: partial, 2/3 saved, 8 requests; last list window 2025-12-10 to 2026-12-09: 2 rows
- Result: recorded. The source publishes report files (one file lists many permits). No handler was built: with Elephant CLI build 230def2 a Transform v2 handler reads captures as text only, so PDF/XLSX reports cannot be read (CLI v2.4.0 adds readCaptureBytes/ocr()), and a report row carries no request that names one permit, so no property-level Seed can cite it. Prepare: CSV text files (one per year, every approval of the year). With the fixed script (county-scripts #117: data.sandiego.gov, the listing page host, added to `hosts`) a host limited to the script's own hosts listed and saved the 2026 and 2025 CSVs.
