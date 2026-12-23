# Address repair: maricopa-az   (2026-12-23, rules 189d73d4 + master sha256 f978b74003d83d42a4129ebd93901ff9706720163588ee6cd9d8623311da15ba, elephant-cli 2.13.1, Counties-trasform-scripts maricopa@county-pipeline-repair/maricopa-az)

## Verdict
Ready for the System check run for the 961 failed parcels it fixes. The other 118,321 failed parcels need a person (Asana task `county-pipeline-repair: maricopa-az`).

## Source
- Producer: package handler `maricopa/bulk/handler.js` (config/transforms.json `maricopa-az`), live as
  `county-archive-maricopa-az-to-elephant-county` 2.0.6 (handler sha256 a823770d…, built from 0ff8dd66).
- Inputs: System loop 1 failed items, 119,282 Transform split zips under
  `runs/elephant-splits/maricopa-az-land-3c59803a/outputs/zips/` (7–9 KB each; all read).
- Error: `ApiGateway.422` / `InvalidMappingOutput`: `/relationships missing required property 'property_has_address'` (County #240).

## Before/after (failed parcels of loop 1)
| | live 2.0.6 | this branch |
| --- | --- | --- |
| groups that validate | 0 | 961 |
| site address written | 0 | 961 (936 Secured Master situs with its unit read once, 25 GIS parcel situs) |
| no situs in any source (CAMA secured/residential, GIS parcel, address points; or `N/A`) | 115,204 | 115,204 |
| `0`/`00000` house number on a non-LandParcel | 2,921 | 2,921 |
| UNPARSEABLE / SCHEMA_PATTERN_FAIL | 1,130 / 2 | 194 / 2 |

Sample (35 parcels: 25 failed, 10 working) fill rates are in `before.json` / `after.json`.

## Checks
Sample: validate 29/29 groups that write an address (6 still fail only on the missing link, as before), county CAR
validate (29 groups, 0 errors), check-county 4/4 PASS, repaired rows equal what the handler wrote (27/27),
sync --check and maricopa/bulk/sync-address.mjs --check PASS, parcel identifiers unchanged (one per group, equal
to the input), no Seed output, determinism (two runs, identical hash CSV and CAR), counts 35 = 27 repaired + 8
reasons. County-wide rule not applied: 2 parcels (10719075L/M, two land parcels whose county situs is the same
"2916 N 35TH AVE STE 4"; the sample-wide pass says MULTIPLE_PARCEL_MATCH, the handler writes each its own situs).

## County change
`maricopa/bulk/handler.js` only:
1. `securedSitusAddress`: when SitusAddress already ends with SitusUnitNumber ("… UNIT 170" and "170"), the text
   handed to the shared `parseAddress` carries the unit once instead of "… UNIT 170 #170". Used only when the shared
   rules read it as the county gives it (`repeatedUnitReadAsGiven`: the unit found is SitusUnitNumber or its last
   words, and the street equals the reading of "<street> #<unit>"); otherwise the Seed's text, as before. This keeps
   e.g. "700 W UNIVERSITY DR E 101" (unit "E 101") unrepaired instead of writing post-directional E and unit 101.
2. `gisSitusAddress`: the GIS parcel feature's situs (StreetNumb … ZipCode) is the last site address source, used only
   when neither Secured nor Residential Master has a situs street, citing the GIS parcels request.
The Seed's text (`seedFiles`) and every other entity are unchanged. Base: main (189d73d4).

## Reasons
- No situs in any source (115,204): e.g. 10101001C (PUC 5400, all situs fields empty). NO_ADDRESS_IN_SOURCE.
- NO_HOUSE_NUMBER (2,921: 2,588 ResidentialCommonElementsAreas, 293 VacantLand, 38 MiscellaneousResidential, 2 other):
  "0 N 125TH WAY", "0 W MERCURY WAY", "00000 E PARKVIEW LN". The lexicon needs a street number unless LandParcel.
- UNPARSEABLE (194): "16576 N 92ND ST -3010", "9455 E RAINTREE DR GR 26", "1275 W BROADWAY RD 1 & 2",
  "700 W UNIVERSITY DR E 103" (kept by the guard), "2908 S 109TH LN PO BOX".
- SCHEMA_PATTERN_FAIL (2): "7279 E E ADOBE DR 101", "4141 N S HERRERA WAY".

## Rules gaps
Unit lists and ranges ("1 & 2", "A/B", "5,6,7,"), dash units ("-1004"), "GR 26", "TRACT C", "PCL B", and a unit
letter that is also a direction ("E 101" read as post-directional E).

## Next
A person reviews and merges this pull request; the county's handler is rebuilt at the merge commit and released
above the version this run made live.
