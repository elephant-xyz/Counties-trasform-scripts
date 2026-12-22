# Address repair: gwinnett-ga   (2026-12-22, rules `_shared/address-repair` at main fdfb2165, master sha256 151fad74…de15fe, elephant-cli 2.0.0-alpha.0 build 230def2, Counties-trasform-scripts gwinnett@83de0e31)

## Verdict
Ready for the System check run: 106 of the 1670 failed parcels fixed. The other 1564 need a person (see the county's Asana task).

## Source
- Producer: package handler `gwinnett/bulk/handler.js` (`config/transforms.json` entry `gwinnett-ga`), live in Transform as
  `county-archive-gwinnett-ga-to-elephant-county` 2.0.5 (built from 44882222, #1017).
- Inputs: the 1670 failed per-parcel split zips of System's loop 1 (`runs/elephant-splits/spl-7c57e74a…/outputs/zips/`,
  about 3.5 KB each), plus 10 working parcels spread over the 315,343-name listing for the unchanged-output check.
- Validation as Transform runs it: elephant-cli `package --embed-captures` (build 230def2, the v2 head), County schema
  `bafkreifo227…` (lexicon #238) with the Seed schema of lexicon f86ae7c. This setup reproduces Transform's single
  finding and its property CIDs on every sample of the failure summary.

## Before/after (1670 failed + 10 working parcels)
| | before (live 2.0.5) | after (this branch) |
| --- | --- | --- |
| parcels with `property_has_address` | 10 | 116 |
| street_name | 10 | 116 |
| street_number | 10 | 10 (the 106 have no house number in the source) |
| street_suffix_type | 10 | 106 |
| city_name / state_code | 10 | 116 |
| postal_code | 10 | 113 (3 have no ZIP in the roll) |
| unit_identifier, plus_four | 0 | 0 |
| not written: NO_HOUSE_NUMBER / UNPARSEABLE / UNIT_REQUIRED_NOT_FOUND | 542 / 459 / 669 | 436 / 459 / 669 |

## Checks (sample: 106 fixed, 30 still-failing failed parcels spread over the list, 10 working parcels)
- `elephant-cli package` (validate, hash, CAR self-check): 106 fixed parcels pass; 1564 fail exactly as before.
- `check-county.mjs`: 4 of 4 PASS (146 rows). The 10 rule-repaired rows agree with what the handler writes.
- `sync.mjs --check`: 284 copies, 0 stale (no generated block changed).
- Property IDs: all 1680 property CIDs equal the live handler's; the Seed is unchanged (same property CID).
- Determinism: the 106 fixed parcels packaged twice give byte-identical `hash-results.csv` and `property.car`.
- Counts: sample site addresses 146 = repaired 10 + reasons 136 (NO_HOUSE_NUMBER 118, UNPARSEABLE 7,
  UNIT_REQUIRED_NOT_FOUND 11). The 106 street-only addresses are NO_HOUSE_NUMBER for the rules and written under
  option A (LandParcel), as the live handler already does for other land parcels.
- `reasons.csv` ids are sample ids (sha of the Seed address and parcel), not published CIDs.

## County change
`gwinnett/bulk/handler.js` `repairSiteAddress`: a condo common area typed LandParcel (PROPCLAS 122 / 322, unimproved)
whose street has no house number gets its street-only address (option A, 18 Dec) and the condo estate held
(decision of 22 Dec), as a condo whose situs has no unit already does. A test and the README say so.
Branch `county-pipeline-repair/gwinnett-ga`, base main (fdfb2165).

## Reasons (the 1564 parcels still failing)
- UNIT_REQUIRED_NOT_FOUND 669: office / retail / warehouse condos (PROPCLAS 355-357, property_type Unit) whose situs
  has no unit, e.g. `3590 BRASELTON HWY`, `2098 TERON TRC`. The lexicon needs a unit for a Unit.
- NO_HOUSE_NUMBER 436: improved HOA areas (PROPCLAS 120, 240), homes (SFR 95, mobile homes 11) and others whose
  situs has a street but no number, e.g. `COMMODORE CT`, `ROCKBRIDGE RD`. The lexicon needs a number unless LandParcel.
- UNPARSEABLE 459 (and 63 of the NO_HOUSE_NUMBER land parcels, whose street the rules cannot split either): unit designators `UN 2841`, `BLD 3 #4`,
  `16 BLG D`, `#6`, two-letter street types `CLS`, `PKW`, `CHS`, `BLV`, `BLF`, `COV`, `CRS`, and `HWY 78 1700-1`,
  `HWY 78 (REAR)`.

## Rules gaps
The shared rules do not read `UN <unit>`, `BLD <n> #<unit>`, `<n> BLG <x>` as units, nor the street types `CLS`, `PKW`,
`CHS`, `BLV`, `BLF`, `COV`, `CRS` (Gwinnett's two/three-letter forms of Close, Parkway, Chase, Boulevard, Bluff,
Cove, Crossing). Examples: `4483 TENCH RD UN 2841`, `4319 DULUTH HWY BLD 3 #4`, `2683 BACK CREEK CHS`,
`2270 HAMILTON CREEK PKW`, `77 BURNS VIEW CT 16 BLG D`.

## Next
A person reviews and merges this pull request; the decisions in the Asana task clear the other parcels.
