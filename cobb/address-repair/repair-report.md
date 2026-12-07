# Address repair: cobb   (2026-12-07, rules main@9296f9f1f328 + master sha256 2c7b282b1d65401187f6bb5a0a22c86880f90f378f3195276cf004fa0168a789, elephant-cli 2.0.0-alpha.0 (build ae7937ad638c), Counties-trasform-scripts cobb@county-pipeline-repair/cobb-ga)

## Verdict        ready, pending S1

## Source
- Producer: Transform mapping `county-archive-cobb-ga-to-elephant-county` 1.0.2 (live), glued from `cobb/scripts/`
  at 3c28a2ca9e9e (handler sha256 c888058254f5…). The scripts on `main` (9296f9f) are byte-identical to that commit.
- Inputs: `s3://elephant-oracle-prepare/prepare/ga/cobb/parcels/2026-12-06/<parcel>.zip` (266,254 parcels in the
  prefix, 10–20 KB each); 7,909 failed in System's county-pipeline run (loop 1, 2026-12-07).

## Failure
7,880 of the 7,909 failed parcels: `InvalidMappingOutput`, `/relationships/property_has_address/to/unit_identifier
must be string` (+ `must match "then" schema`). The lexicon's `property_has_address` rule needs a `unit_identifier`
when the property is a `Unit`, has a condominium-like estate or is an `ApartmentUnit`/`Loft`. Cobb condos whose qPublic
`PropertyAddress` has no unit (e.g. `401 CARRYBACK DR`, Class R3 Condominium; nothing on the page names a unit) were
written as a structured address with `unit_identifier: null` and linked from the County group.
8 more: a deed file `original_url` copied from a page href with a character a URI does not allow (`\`, `` ` ``, `]`,
spaces), refused as "must be a valid URI".

## Before/after   (sample of 75: 50 failed parcels + 25 spread over the county; scripts mode)
| field | before (fill) | after (fill) |
|---|---|---|
| structured site addresses written | 73 / 75 | 23 / 75 |
| street_number, street_name, state_code | 0.973 | 0.307 |
| street_suffix_type | 0.96 | 0.307 |
| street_pre_directional_text | 0.04 | 0 |
| street_post_directional_text | 0.12 | 0.013 |
| unit_identifier | 0.027 | 0.027 |
| city, postal codes, unnormalized | 0 | 0 |

The drop is the 50 condos without a unit, now `UNIT_REQUIRED_NOT_FOUND` (the lexicon refused their structured address,
so it was never published). Dry run of the shared rules on the sample (`repair-county.mjs`): 23 repaired,
50 `UNIT_REQUIRED_NOT_FOUND`, 2 `NO_HOUSE_NUMBER`; the scripts wrote the same outcome per row (75/75 agree).

## Checks         (sample of 75)
- `elephant-cli validate` (live manifest): 75/75, 0 finding rows.
- `elephant-cli hash` + `validate` of the sample CAR: 75/75, "CAR passed every check".
- Determinism: two runs give byte-identical `hash.csv` and CAR.
- `check-county.mjs`: 4/4 PASS. `sync.mjs --check`: 2 copies, 0 stale. `node --test _shared/address-repair/test`: 20/20.
  `cobb/scripts/cobb_transform.test.js`: 18/18.
- Property IDs (run as Transform runs them, `elephant-cli package` with the glued handler): the 100 summary samples'
  property CIDs equal the ones Transform reported; 11 control parcels give byte-identical `property.car` and
  `hash-results.csv` with the live and the new handler. Seed: never rewritten by the runtime; `parcel.json` identical.
- Counts: 75 site addresses = 23 repaired + 50 + 2 reason codes.

## County change
- `cobb/scripts/data_extractor.js`: after `parseAddress`, a situs with no unit on a property the shared rules'
  `unitRequired` marks condo-like **and** the lexicon needs a unit for gets `UNIT_REQUIRED_NOT_FOUND`: no structured
  address and no County `property_has_address`, as every other reason code (#768).
- `cobb/scripts/data_extractor.js`: a deed file's `original_url` keeps the page's href with every character a URI path
  does not allow percent-encoded (e.g. `.../Document/DE/\2054/362` -> `.../DE/%5C2054/362`); valid links unchanged.
- `cobb/scripts/cobb_transform.test.js`: regression tests (condo without unit, apartment complex, single family, deed
  links with `\` and `]`).
- Branch `county-pipeline-repair/cobb-ga`, base `main` (it has `_shared/address-repair/`).

## Reasons        (sample)
- `UNIT_REQUIRED_NOT_FOUND` 50: `401 CARRYBACK DR`, `739 OLDE TOWNE LN`, `729 OLDE TOWNE LN` (all Condominium).
- `NO_HOUSE_NUMBER` 2 (street-only situs on land parcels).
- County-wide rule (2+ homes at one street address) not applied: Transform converts one parcel per call.

## Rules gaps
- The shared `unitRequired` also marks `property_type` `Apartment` as condo-like. Cobb writes `Apartment` for whole
  apartment complexes (LUC 211/211A/211C, `MultiFamily5Plus`), which have no unit and whose structured address the
  lexicon accepts. This change applies the rule only where the lexicon also needs a unit. A person should decide
  whether `Apartment` belongs in the rules' condo-like set.

## Next
A person merges this pull request; the county's handler is rebuilt at the merge commit and released above the version
this run activated.
