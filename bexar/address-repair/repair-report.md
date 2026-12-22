# Address repair: bexar-tx   (2026-12-22, rules from `_shared/address-repair` at main e7538840 (sync --check: 0 stale), elephant-cli 2.0.0-alpha.0 build-e54ada1a, Counties-trasform-scripts bexar@7cb2af62)

## Verdict
Ready, pending S1. **Not live**: the go-live gate needs every failed parcel to pass with the new handler, and 4,572 of the
11,139 still fail for causes outside the county scripts (below, and the county's Asana task).

## Source
- Producer: `bexar/scripts/` (five-script bundle glued by county-pipeline-configuration `county-release.mjs`).
- Inputs: the 11,139 bexar-tx zips of System's loop 1 failed items (invocation 759763e8), all from Transform's bulk split
  `runs/elephant-splits/spl-58425ae8…/outputs/zips/` (751,356 zips, 5–50 KB each), and 10 working parcels spread over
  that list (every 75,135th name: 1000001 … 685000). `county-archive-bexar-tx-bulk` lists no version, so these ran on
  `county-archive-bexar-tx`.
- Live handler: `county-archive-bexar-tx-to-elephant-county` 1.0.12, a build of f15f30ec (= main's `bexar/scripts`).

## Cause
Transform: `ApiGateway.422` `InvalidMappingOutput`, `/relationships missing required property 'property_has_address'`
(all 100 summary samples). With the live 1.0.12 handler, 6,319 of the 11,139 already write a site address (they sit in the
middle of the failed list and most likely failed on an earlier version, 1.0.9–1.0.11 were all active today); 4,820 write none.
Three of those causes are in the county scripts:
1. Transform's split zips write the Seed text as the page's two situs lines joined with `", "`. The scripts only recognised
   the page lines when joined with a space, so BCAD's unit after the street (`15370 INTERSTATE 35 S 2`) never got the
   `UNIT` designator and the street name failed the schema pattern.
2. Unimproved parcels with no mapped state code (none, X, G3, bare C: exempt land, quarry tracts, commercial lots) were
   typed `VacantLand`, deprecated in lexicon #238, so Option A (a LandParcel keeps a street-only situs) did not apply.
3. Twelve parcels have a registered Seed whose `unnormalized_address` is null while BCAD's page shows the situs.

## County change
`bexar/scripts/data_extractor.js`: the page's situs lines are used when the Seed text equals them joined with a space or
with `", "`, or when the Seed has no text; an unimproved parcel with an unmapped state code is a `LandParcel` (as unimproved
C1/O1/D/E/F/J already are). `build_status` stays `VacantLand`. Three new unit tests; one mapped-work assertion updated
(the fixture's Seed text is exactly the page lines joined with `", "`, so the address is now recorded as read from
`Location.FullAddress`). Branch `county-pipeline-repair/bexar-tx`, base `main`.

## Before/after (the 11,139 failed parcels)
| | live 1.0.12 | fix |
| --- | --- | --- |
| site addresses written | 6,319 | 6,567 (+248) |
| property_type VacantLand | 193 | 0 (LandParcel) |
| still no site address | 4,820 | 4,572 |
Fill rates per field are in `before.json` and `after.json`.

## Checks
- bexar unit tests 21/21 (`BEXAR_BCAD_FIXTURE=bexar/fixtures/bcad`); shared tests 34/34; `sync.mjs --check`: 284 copies, 0 stale.
- check-county.mjs on 11,149 rows (failed + controls): 4/4 PASS (coverage, lexicon rules, determinism, property cids).
  `address_cid` in `reasons.csv` is `seed-address-<parcel>` (no local CAR, see below).
- No data lost (count-records, live 1.0.12 vs fix, every failed parcel + 10 controls, no file cap, no handler error):
  253 parcels change; the only changes are `property_type` VacantLand → LandParcel (193) and 248 added `address_1` +
  `property_has_address` (with the relationships whose hash follows the retyped property). Protected links: no drop.
- Controls: all 10 record-for-record identical.
- Determinism: re-counting 50 parcels gives byte-identical counts.
- Seed / property IDs: the handler writes no Seed file; `parcel` records unchanged on every parcel.
- elephant-cli package (`--offline --embed-captures`, 512-file cap, 120 s), every failed parcel, both handlers: 6,567 with the fix
  (6,319 live) have no finding but the two this CLI build raises on **every** Bexar parcel, working ones and controls included,
  with either handler (`company_has_mailing_address/0/~1` CID pattern, Seed `address_has_parcel`), which Transform does not
  raise (its 422 bodies list one finding). So no local CAR to compare byte for byte; the record comparison above stands for it.
  Average 253 ms per parcel, none over 10 s.

## Reasons (shared rules dry run, 11,149 rows)
NO_HOUSE_NUMBER 4,687 (most are street-only situs: Option A keeps the LandParcel ones), UNPARSEABLE 805, SCHEMA_PATTERN_FAIL 758,
NO_ADDRESS_TEXT 78, UNIT_REQUIRED_NOT_FOUND 36 and MULTIPLE_PARCEL_MATCH 20 (county-wide rule not applied in Transform).

## Not fixed here (need a person, county Asana task)
- 3,216 improved properties whose BCAD situs has no house number: the lexicon needs a street_number on any non-LandParcel.
- Shared rules gaps: a single-letter word in the street name (`W CESAR E CHAVEZ BLVD`, `ROBERT E LEE`, `CLAUDE W BLACK`,
  `AVENUE E ST`) 657; a city line without city/state or with a 6-digit ZIP 181; house-number ranges (`1712 - 1714 W GRAMERCY PL`) 46;
  a unit before the street (`18998 #2 SENIOR RD`) 11; other shapes (`MILKY WAY DAWN`, `ROCK MILL DAM`, `VIA SE VILLA`, `10TH ST`
  with no number) 383.
- 78 parcels with no situs street at all in BCAD's data.

## Next
A person reviews this pull request. Once the problems above are cleared (or the gate is relaxed for them), release the
handler from the merge commit with a version above 1.0.12 and run the county's failed parcels again.
