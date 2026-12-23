# Address repair: denton-tx   (2026-12-22, rules origin/main 56b5f4fb (generated block master sha256 151fad74…), elephant-cli build-e54ada1a (2.0.0-alpha.0), Counties-trasform-scripts denton@77298cd6)

## Verdict
Ready for the System check run (pending S1, as every county using the shared rules). Not live: most of the county's
failed parcels have no site address the lexicon accepts in the DCAD data (see the county's Asana task).

## Source
- Producer: `denton/bulk/handler.js` (package handler, `config/transforms.json` entry `denton-tx`), live in Transform as
  `county-archive-denton-tx-to-elephant-county` 2.0.7 (built from 3c59803a, already holding #994).
- Inputs: all 22,391 failed parcels of System run `042045c3-ed86-4bec-a363-5c5b6cbe8fac` (Transform split
  `spl-c94a9556…/outputs/zips/`, 498 MB) and 10 working parcels spread over the 379,848-zip split listing.

## Root cause (the part a county script can fix)
Option A (`streetWithoutNumber`) keeps a no-number situs for a `LandParcel`, but it refused every text that starts
with a digit, so an ordinal street name ("6TH ST, JUSTIN, TX 76247", "1ST ST", "2ND ST") was read as a house number and
the land got no site address; `property_has_address` is required, so its County group failed.

## County change
`streetWithoutNumber`: a leading ordinal (`1ST`…`999TH` followed by more text) is the street, unless the street part
holds `&` or `/` (two streets, "2ND & 3RD ST", stay unwritten). Test: option A test extended (6TH ST written, 2ND & 3RD ST
not). Generated `_shared/address-repair` block untouched. Branch `county-pipeline-repair/denton-tx` from `main`.

## Before/after (all 22,391 failed parcels, live 2.0.7 vs fix)
| | live | fix |
| --- | --- | --- |
| package clean (local-only findings aside) | 7,565 | 7,869 |
| site addresses written | 7,588 | 7,892 (+304 ordinal streets, street_number null) |
| parcels passing on live that fail on the fix | – | 0 |

## Checks (sample: 28 failed parcels across every group + 10 working parcels)
validate (pinned `package`, offline with Transform's County schema `bafkreifo22…`): only the fix's intended change;
check-county (i)–(iv) PASS; `sync.mjs --check` PASS; denton/bulk tests 30/30; shared tests 34/34; property CIDs
unchanged 28/28; Seed untouched (the handler never writes it); determinism 28/28; protected links: no drops;
10 working parcels: identical records.

## Reasons (failed parcels still without a site address on the fix)
- no situs at all: 5,692 · situs city and ZIP only: 5,707 · improved, street but no house number: 2,258
- vacant land, no usable street name (intersection, highway pair, placeholder "."): 113
- shared rules UNPARSEABLE: 486 (e.g. "140 BOEING WAY HANGAR 10", "67 HIDDEN VALLEY AIRPARK", "318 W CONGRESS ST & 1/2")
- SCHEMA_PATTERN_FAIL: 187 (malformed DCAD ZIP+4 such as "76201-40ND", "LITTLE ELM75068-4073")
- condominium without a unit: 55 · primary situs empty, secondary situs has a street: 1

## Rules gaps
UNPARSEABLE and SCHEMA_PATTERN_FAIL rows above (filed in Asana).

## Next
A person decides the Asana subtasks; this pull request is merged; the handler is rebuilt and released; a new
county-pipeline run converts the parcels again.
