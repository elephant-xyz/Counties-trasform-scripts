# Osceola County, FL (FIPS 12097)

County data group from the Osceola County Property Appraiser's public parcel API, run end to end with
Elephant CLI 2 on three sample parcels on 2026-12-16 (Asana story 1221601329457062).

| Data group | Source | Result |
|---|---|---|
| County | Osceola County Property Appraiser, `search.property-appraiser.org/api/v1` (public OData API behind the record search) | 3 of 3 sample parcels validated, hashed and packed |

Exact results, gaps and the changes made to the transform are in
[`docs/osceola-county-findings.md`](docs/osceola-county-findings.md); the source and its access notes are in
[`docs/osceola-sources.yaml`](docs/osceola-sources.yaml).

## Layout

| Folder | Holds |
|---|---|
| `scripts/` | The existing five-script appraiser transform, repaired for the current lexicon, plus `address-repair.js` (generated copy of `_shared/address-repair`; never edit) |
| `pipeline/run.sh` | seed → prepare → transform → validate → hash → validate CAR → export-tables |
| `fixtures/` | One parcel's capture and seed row (`052527409200011890`) |
| `docs/` | Findings and sources catalog |

## Run

The prepare step lives in [`elephant-xyz/county-scripts`](https://github.com/elephant-xyz/county-scripts), `osceola-fl/prepare/`: `flow.json` (the multi-request flow `elephant-cli prepare` runs per parcel, 8 GETs) and `build-seed.js` (the seed CSV). This folder holds the transform.

Needs a county-scripts checkout, Node 22+ (for `build-seed.js` only) and Elephant CLI 2, build `94db3af` or newer (packed `hash`).
Tested with build `230def2499599d59c0b9d2b04860d79d9571b38a`.

```bash
OSCEOLA_WORK_DIR=<work dir> COUNTY_SCRIPTS_DIR=<county-scripts checkout> ELEPHANT_CLI=<path to elephant-cli> osceola/pipeline/run.sh <parcel-id> [...]
# optional: ATLAS_PAGE=<atlas checkout>/counties/FL/osceola.json to let export-tables write the group entry
```

| Variable | Meaning |
|---|---|
| `OSCEOLA_WORK_DIR` | Work folder: seed, captures, outputs, CAR, tables |
| `COUNTY_SCRIPTS_DIR` | Checkout of `elephant-xyz/county-scripts` (prepare step in `osceola-fl/prepare/`) |
| `ELEPHANT_CLI` | Elephant CLI 2 binary (default `elephant-cli` on `PATH`) |
| `ATLAS_PAGE` | Optional Atlas page for `export-tables --atlas-page` |

Per parcel: `transform` (seed mode) on a one-row seed CSV; the seed files are flattened to the ZIP root;
`prepare --multi-request-flow-file <county-scripts>/osceola-fl/prepare/flow.json` writes `<parcel>.json` with the eight answers;
`transform --scripts-zip ... --embed-captures` writes the County group. `--embed-captures` is required: the
County group now requires `source_http_request_has_source_document`.

Upload (`elephant-cli upload` to Filebase), the `car` file step and the Atlas PR follow
`use-oracle/reference/car-publication.md` and are not in `run.sh`.

## Pacing

One request at a time per site, one second between parcels; a parcel is 1 seed request plus 8 flow requests.
No token, cookie or challenge was met on 2026-12-16. Throughput for a full county was not measured.

## Reuse

Reused: `scripts/` (the existing Osceola transform, repaired, see findings) and `_shared/address-repair`.
New: `pipeline/`, `docs/`, `fixtures/`. No Restate runtime file was changed.
