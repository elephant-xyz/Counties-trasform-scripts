# middlesex-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## middlesex-ma-cambridge-addition-alteration-socrata

- Source: Cambridge Building Permits: Addition/Alteration (socrata), endpoint `https://data.cambridgema.gov/resource/qu2z-8suj.json`
- Script: `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-cambridge-addition-alteration-socrata.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 3 rows
- Result: passed_partial: 1/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 1234864: unlinked: the permit names no parcel number (address 245 Hampshire St, Cambridge, MA 02139)
  - 1236265: linked to parcel F_761241_2955919 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - 1236941: unlinked: the permit names no parcel number (address 650 East Kendall St, Cambridge, MA 02142)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=49); layer and id from county-scripts middlesex-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 49
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/middlesex-ma-cambridge-addition-alteration-socrata/`

## middlesex-ma-cambridge-new-construction-socrata

- Source: Cambridge Building Permits: New Construction (socrata), endpoint `https://data.cambridgema.gov/resource/9qm7-wbdc.json`
- Script: `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-cambridge-new-construction-socrata.js`
- Prepare: prepared, 3/3 saved, 6 requests; last list window 2026-12-03 to 2026-12-09: 4 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - 1185584: linked to parcel F_769180_2959123 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - 1197987: linked to parcel F_754900_2969666 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - 1205562: linked to parcel F_756073_2969518 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=49); layer and id from county-scripts middlesex-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 49
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/middlesex-ma-cambridge-new-construction-socrata/`

## middlesex-ma-malden-energov

- Source: City of Malden Permit Portal (EnerGov) (energov), endpoint `https://maldenma-energovweb.tylerhost.net/apps/selfservice/api/energov/search/search`
- Script: `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-malden-energov.js`
- Prepare: prepared, 3/3 saved, 13 requests; last list window 2026-12-09 to 2026-12-09: 8 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - ELEC-079652-2026: linked to parcel F_775857_2980904 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - ELEC-079655-2026: linked to parcel F_772401_2981374 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - SHMT-079512-2026: linked to parcel F_775978_2979048 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=165); layer and id from county-scripts middlesex-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 165
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/middlesex-ma-malden-energov/`

## middlesex-ma-somerville-socrata

- Source: Somerville Applications for Permits and Licenses (socrata), endpoint `https://data.somervillema.gov/resource/nneb-s3f7.json`
- Script: `elephant-xyz/county-scripts#104 middlesex-ma/permit/middlesex-ma-somerville-socrata.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 27 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - B26-001807: linked to parcel F_757805_2970076 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - DP26-000180: linked to parcel F_761344_2970176 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - DP26-000181: unlinked: source parcel 042-F-00015-000002 is not in the county format /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (address 42 HUDSON ST, SOMERVILLE MASSACHUSETTS, MA 02143: address matches no parcel); source parcel 042-F-00015-000002 is not in the county format /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=274); layer and id from county-scripts middlesex-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 274
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/middlesex-ma-somerville-socrata/`
