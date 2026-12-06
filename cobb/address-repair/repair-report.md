# Address repair: cobb   (2026-12-06, rules 3c28a2ca9e9e + master sha256 2c7b282b1d65401187f6bb5a0a22c86880f90f378f3195276cf004fa0168a789, elephant-cli 2.0.0-alpha.0 (build ae7937ad638c), Counties-trasform-scripts cobb@3c28a2ca9e9e8aaec378fa8225cbd93fe44ddf40)

## Verdict        ready, pending S1

## Source
- Producer: Transform mapping `county-archive-cobb-ga-to-elephant-county` 1.0.2, glued from `cobb/scripts/` at
  3c28a2ca9e9e (handler sha256 c888058254f5…).
- Inputs: `s3://elephant-oracle-prepare/prepare/ga/cobb/parcels/2026-12-06/<parcel>.zip` (266,254 parcels in the
  prefix; 7,909 failed in System's county-pipeline run, loop 1; 10–20 KB each).

## Failure
Every failed parcel: `InvalidMappingOutput`, `/relationships/property_has_address/to/unit_identifier must be string`
and `/relationships/property_has_address must match "then" schema`. The lexicon's `property_has_address` rule needs
a `unit_identifier` when the property is a `Unit`, has a condominium-like estate (Condominium, Cooperative,
Timeshare, NonWarrantableCondo) or is an `ApartmentUnit`/`Loft`. Cobb condos (Style CONDOMINIUM, LUC 106) whose
qPublic `PropertyAddress` has no unit (e.g. `4560 WOODLAWN GATES LN`) were written as a structured address without
one and linked from the County group.

## Before/after   (sample of 75: the first 50 failed parcels + 25 spread over the county)
| field | before (fill) | after (fill) |
|---|---|---|
| structured site addresses written | 74 / 75 | 24 / 75 |
| street_number, street_name, street_suffix_type, state_code | 0.987 | 0.32 |
| street_post_directional_text | 0.053 | 0.053 |
| unit_identifier | 0.013 | 0.013 |
| pre-directional, city, postal codes, unnormalized | 0 | 0 |

The drop is the 50 condos without a unit, now `UNIT_REQUIRED_NOT_FOUND` (their structured address was refused by the
lexicon, so it was never published). The 25 working parcels are byte-identical (`property.car`) to the live handler.
Dry run of the shared rules on the sample (`repair-county.mjs`): 24 repaired, 50 `UNIT_REQUIRED_NOT_FOUND`,
1 `NO_HOUSE_NUMBER`, the same outcome per row as the scripts wrote (75/75 agree).

## Checks         (sample of 75)
- `elephant-cli validate` per parcel: 75/75 pass (live manifest), twice.
- `elephant-cli hash` + CAR of the sample: 75/75; two runs give byte-identical `hash.csv` and CAR (determinism).
- `check-county.mjs`: 4/4 PASS (coverage, lexicon rules, determinism, property IDs).
- `sync.mjs --check`: 2 copies, 0 stale; `node --test _shared/address-repair/test/*.test.mjs`: 20/20.
- Property IDs and Seed: run as Transform runs them (`elephant-cli package` with the glued handler; the runtime
  never rewrites the Seed). The property CIDs of the failed parcels equal those Transform reported for them; the
  25 working parcels and 10 more control parcels give byte-identical `property.car` and `hash-results.csv`.
  (Scripts mode is not the reference: there the script's own `data/address.json` replaces the Seed address.)
- Counts: 75 site addresses = 24 repaired + 50 + 1 reason codes.
- `cobb/scripts/cobb_transform.test.js`: 18/18.

## County change
- `cobb/scripts/data_extractor.js`: after `parseAddress`, a situs with no unit on a property the shared rules'
  `unitRequired` marks condo-like **and** the lexicon needs a unit for gets `UNIT_REQUIRED_NOT_FOUND`: no
  structured address and no County `property_has_address`, as every other reason code (#768).
- `cobb/scripts/data_extractor.js`: a deed file's `original_url` keeps the page's href with every character a URI
  path does not allow percent-encoded. Eight failed parcels' pages link deeds with a stray `` ` ``, `\`, `]` or spaces
  in the book/page (e.g. `.../Document/DE/\2054/362` -> `.../DE/%5C2054/362`); valid links are unchanged.
- `cobb/scripts/cobb_transform.test.js`: regression tests (condo without unit, apartment complex, single family,
  deed links with `\` and `]`). 18/18 pass.
- Branch `county-pipeline-repair/cobb-ga`, base `main` (it has `_shared/address-repair/`).

## Reasons        (sample)
- `UNIT_REQUIRED_NOT_FOUND` 50: `739 OLDE TOWNE LN`, `741 OLDE TOWNE LN`, `729 OLDE TOWNE LN` (all Condominium).
- `NO_HOUSE_NUMBER` 1: `COLUMNS DR` (VacantLand).
- County-wide rule (2+ homes at one street address) not applied: Transform converts one parcel per call.

## Rules gaps
- The shared `unitRequired` also marks `property_type` `Apartment` as condo-like. Cobb writes `Apartment` for whole
  apartment complexes (LUC 211/211A/211C, `MultiFamily5Plus`), which have no unit and whose structured address the
  lexicon accepts. Applying the shared rule to them would drop valid addresses, so this change applies it only where
  the lexicon also needs a unit. A person should decide whether `Apartment` belongs in the rules' condo-like set.

## Next
A person merges this pull request; the county's handler is rebuilt at the merge commit and released above the
version this run activated.
