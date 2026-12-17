# middlesex-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## middlesex-ma-cambridge-addition-alteration-socrata

- Source: Cambridge Building Permits: Addition/Alteration (socrata), endpoint `https://data.cambridgema.gov/resource/qu2z-8suj.json`
- Script: `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-cambridge-addition-alteration-socrata.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 3 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 1234864: unlinked: the permit names no parcel number (address 245 Hampshire St, Cambridge, MA 02139)
  - 1236265: unlinked: the permit names no parcel number (address 134 Magazine St, Unit 2, Cambridge, MA 02139)
  - 1236941: unlinked: the permit names no parcel number (address 650 East Kendall St, Cambridge, MA 02142)
- Fixture: `fixtures/middlesex-ma-cambridge-addition-alteration-socrata/`

## middlesex-ma-cambridge-new-construction-socrata

- Source: Cambridge Building Permits: New Construction (socrata), endpoint `https://data.cambridgema.gov/resource/9qm7-wbdc.json`
- Script: `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-cambridge-new-construction-socrata.js`
- Prepare: prepared, 3/3 saved, 6 requests; last list window 2026-12-03 to 2026-12-09: 4 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 1185584: unlinked: the permit names no parcel number (address 235 Third St, Cambridge, MA 02141)
  - 1197987: unlinked: the permit names no parcel number (address 98 Clay St, Cambridge, MA 02140)
  - 1205562: unlinked: the permit names no parcel number (address 30 Dudley St, Cambridge, MA 02140)
- Fixture: `fixtures/middlesex-ma-cambridge-new-construction-socrata/`

## middlesex-ma-malden-energov

- Source: City of Malden Permit Portal (EnerGov) (energov), endpoint `https://maldenma-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-malden-energov.js`
- Prepare: prepared, 3/3 saved, 13 requests; last list window 2026-12-09 to 2026-12-09: 8 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC-079652-2026: linked to parcel 097-421-123 (source parcel number)
  - ELEC-079655-2026: linked to parcel 050-280-001 (source parcel number)
  - SHMT-079512-2026: linked to parcel 084-403-328 (source parcel number)
- Fixture: `fixtures/middlesex-ma-malden-energov/`

## middlesex-ma-somerville-socrata

- Source: Somerville Applications for Permits and Licenses (socrata), endpoint `https://data.somervillema.gov/resource/nneb-s3f7.json`
- Script: `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-somerville-socrata.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 27 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - B26-001807: linked to parcel 017-D-00020-000000 (source parcel number)
  - DP26-000180: linked to parcel 027-G-00025-000000 (source parcel number)
  - DP26-000181: linked to parcel 042-F-00015-000002 (source parcel number)
- Fixture: `fixtures/middlesex-ma-somerville-socrata/`
