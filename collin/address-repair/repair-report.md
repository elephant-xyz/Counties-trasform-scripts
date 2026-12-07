# County repair: collin-tx (loop 1), 2026-12-07

Verdict: fixed and live in Transform (version 1.0.3 from ecaad32); the pull request could not be opened by the agent (tool unavailable), a person opens it from this branch.

## Diagnosis

- **Failure (System loop 1):** 19,962 `collin-tx` parcels rejected by `POST /transform/transactions` with `422 InvalidMappingOutput`. Every finding is on `/relationships/property_has_address`: `missing required property 'street_name'`, `missing required property 'street_number'` ("must match else schema"), or `/to/unit_identifier must be string` ("must match then schema").
- **Transform error type:** `InvalidMappingOutput` (lexicon `property_to_address`: every property address needs `street_name`; every property but a `LandParcel` needs `street_number`; a `Unit`, a condo-like estate or an `ApartmentUnit`/`Loft` form needs `unit_identifier`).
- **Root cause:** `collin-tx` runs `bulk/handler.js` with the `atlas-county-group` base, which re-emits the County group published on Atlas, where `property_has_address` points at the Seed address. Collin's Seeds are structured (no `unnormalized_address`); on the failed parcels they carry only city, ZIP and lot (no street on the source row), or a street on a `Unit` with no unit identifier. `repairSiteAddress` (#768) omits the link on a reason code only for Seeds with unnormalized text, so these structured Seeds kept a link the lexicon now refuses.
- Reproduced at `3c28a2ca9e9e8aaec378fa8225cbd93fe44ddf40` (default branch head, the commit the live handler `1.0.2` was built from; handler sha256 `ee1fece5…` matches Transform's).

## Change (`bulk/handler.js` only, plus a test)

- `repairSiteAddress`: a structured Seed address (or one with no text at all) linked from `property_has_address` is kept exactly as published when the lexicon's `property_to_address` rules accept it; when they refuse it, the County link is omitted and the shared reason code recorded (`NO_ADDRESS_TEXT`, `NO_HOUSE_NUMBER`, `UNIT_REQUIRED_NOT_FOUND`), the same treatment #768 gives unparsed addresses. The Seed `address.json` is untouched, so property CIDs do not change; the address (city, ZIP, lot) stays published in the Seed group (`address_has_parcel`).
- No address rule of our own: nothing is split or standardized; the check only mirrors the lexicon's acceptance conditions. `_shared/` untouched, the generated rules block untouched (`sync.mjs --check`: 0 stale).
- `bulk/handler.js` is shared by the bulk counties; this changes only outputs the lexicon already refuses (a link to an address it rejects). Other bulk counties' handlers are pinned to their own commits and change only when rebuilt.
- Base: `main` (has `_shared/address-repair/`). No `<folder>/address-repair/` report folder was committed: `collin-tx` has no county folder (its handler is `bulk/handler.js`), so the report is here.

**Reason codes on the 19,962 failed parcels:** `NO_ADDRESS_TEXT` 11,583 (Seed has city, ZIP and lot only; the source row has no street); `UNIT_REQUIRED_NOT_FOUND` 8,379 (all `property_type: Unit`, no unit identifier in the source).

**For a person (not changed here):** the 8,379 `Unit` parcels have complete street addresses, and their legal descriptions carry "UDI" (undivided interest), e.g. `… LOT 1; UDI 2021`. If `Unit` is a misclassification of the published base, correcting `property_type` would let the County link stay. That is a base-data decision, out of this fix's scope; no unit was invented.

## Sample checks (run on this branch)

| Check | Result |
| --- | --- |
| `node --test bulk/test/*.test.mjs` (new test for structured Seeds) | 18/18 pass |
| `node --test _shared/address-repair/test/*.test.mjs`, `sync.mjs --check` | pass, 0 stale |
| Reproduce at `3c28a2c` with the live handler (`1.0.2`, sha256 `ee1fece5…`) on the 100 summary samples | 100/100 fail as System reported |
| `elephant-cli package` (pinned build `ae7937ad`, lexicon validate + hash + CAR self-check, 512-file limit) on **all 19,962** failed parcels with the new handler | 19,962/19,962 pass; none over 10 s (max 120 ms) |
| Property CIDs (100 samples: new output vs the CID in Transform's findings) | 100/100 identical |
| Determinism (20 samples packaged twice) | byte-identical `hash-results.csv` and `property.car` |

The first packaging pass hit `502` loading the lexicon manifest for some parcels (infrastructure); those were re-run `--offline` against the schema cache loaded from the live manifest in the same run.

## Go-live gate

- **Failed parcels:** 19,962/19,962 package with the new handler (no parcel blockers).
- **No data lost (`count-records.mjs`, all 19,962, live vs new, both `error: null`):** every parcel differs identically: `relationship:property_has_address` 1 → 0, and the property's link signature (`links-of:property`) changes accordingly. No entity is missing, added or changed; nothing else differs. The dropped link pointed at the Seed address the lexicon refuses as the property address (no `street_name`, or a `Unit` with no `unit_identifier`); that address record stays published unchanged in the Seed group.
- **Nothing else changes:** 10 working Collin parcels spread over the sorted list of 463,809 (`10000`, `17722`, `2033400`, `2114728`, `2553930`, `2644727`, `2739981`, `2817304`, `2889565`, `2955441`): `hash-results.csv` and `property.car` byte-identical between the live and new handler. No changed working parcels.

## Live in Transform

`county-archive-collin-tx-to-elephant-county` version **1.0.3** built from `ecaad32fbe13af6f34dbe2638fef1c8247cb7471` (handler sha256 `77c3b8f8f01831ef9819478f0e172a951158aa026f19a3000a562b5fd4e491dc`) is active on the environment since this run (previous **1.0.2** from `3c28a2ca9e9e8aaec378fa8225cbd93fe44ddf40`). Check transaction on parcel `1000605`: `200`, answered by `1.0.3` with that sha256.

**Rollback:** only while `1.0.3` is still the active version (`GET /transform/mappings/<ID>/versions`, latest `activated_at`); if a newer version is active, rolling back would undo that release. In `county-pipeline-configuration`: `node scripts/county-release.mjs rollback <scripts checkout> collin-tx <GET .../versions/1.0.2 answer> body.json 3c28a2ca9e9e8aaec378fa8225cbd93fe44ddf40`, then `PUT /transform/mappings/county-archive-collin-tx-to-elephant-county/versions/1.0.2` with `body.json` (re-registers identical content with `"activate": true`).

After the merge, a person rebuilds the handler at the merge commit with a version above `1.0.3`.

Fixes the failure System reported in loop 1.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
