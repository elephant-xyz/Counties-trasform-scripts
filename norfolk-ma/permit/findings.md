# norfolk-ma permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## norfolk-ma-braintree-permiteyes

- Source: Town of Braintree PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/braintree/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-braintree-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 25 rows
- Result: unlinked: 0/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - G-26-0413: unlinked: the permit names no parcel number (address 84 CONRAD STREET, BRAINTREE, MA)
  - P-26-0785: unlinked: the permit names no parcel number (address 117 ELEANOR DRIVE, BRAINTREE, MA)
  - SH-26-1581: unlinked: the permit names no parcel number (address 87 COCHATO ROAD, BRAINTREE, MA)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=40); layer and id from county-scripts norfolk-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 40
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/norfolk-ma-braintree-permiteyes/`

## norfolk-ma-foxborough-permiteyes

- Source: Town of Foxborough PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/foxborough/ajax/getpublicview.php`
- Script: `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-foxborough-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 7 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0721: linked to parcel M_218031_864982 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - E-26-0723: linked to parcel M_220592_868571 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - SH-26-1049: linked to parcel M_220592_868571 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=99); layer and id from county-scripts norfolk-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 99
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/norfolk-ma-foxborough-permiteyes/`

## norfolk-ma-milton-permiteyes

- Source: Town of Milton PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/milton/ajax/getpublichome.php`
- Script: `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-milton-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 7 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - G-26-0714: linked to parcel F_765061_2917529 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - G-26-0716: linked to parcel F_770132_2922747 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - P-26-0715: linked to parcel F_770132_2922747 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=189); layer and id from county-scripts norfolk-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 189
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/norfolk-ma-milton-permiteyes/`

## norfolk-ma-randolph-permiteyes

- Source: Town of Randolph PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/randolph/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-randolph-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 22 rows
- Result: passed_partial: 2/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0759: unlinked: the permit names no parcel number (address 25 WARREN ST, RANDOLPH, MA)
  - R-26-0611: linked to parcel F_783886_2884879 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - R-26-0612: linked to parcel F_780777_2880297 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=244); layer and id from county-scripts norfolk-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 244
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/norfolk-ma-randolph-permiteyes/`

## norfolk-ma-stoughton-permiteyes

- Source: Town of Stoughton PermitEyes public portal (permiteyes), endpoint `https://permiteyes.us/stoughton/ajax/getbuildingpublichome.php`
- Script: `elephant-xyz/county-scripts#104 norfolk-ma/permit/norfolk-ma-stoughton-permiteyes.js`
- Prepare: prepared, 3/3 saved, 5 requests; last list window 2026-12-09 to 2026-12-09: 9 rows
- Result: passed: 3/3 permits validated (whole Property Improvement group + Seed; hash and CAR validated when > 0)
  - E-26-0826: linked to parcel F_766598_2869081 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - G-26-0687: linked to parcel F_768972_2871518 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
  - P-26-0686: linked to parcel F_759181_2869195 (unique exact address in https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query)
- Address link: `parcelLookup` https://arcgisserver.digital.mass.gov/arcgisserver/rest/services/AGOL/MassachusettsPropertyTaxParcels/FeatureServer/4/query (LOC_ID by exact SITE_ADDR, where TOWN_ID=285); layer and id from county-scripts norfolk-ma/county.js (MassGIS L3_ASSESS, idField LOC_ID); town TOWN_ID 285
- Source parcel: The source's own map-block-lot is not the county parcel id (county-scripts norfolk-ma/county.js: MassGIS LOC_ID, /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/), so it is not used for the link; the permit is linked only by a single exact site-address match (parcelLookup).
- Parcel id format: linked ids match county.js LOC_ID /^[FM]_[0-9]{4,7}_[0-9]{5,8}$/ (port/county-lane-3-1)
- Fixture: `fixtures/norfolk-ma-stoughton-permiteyes/`
