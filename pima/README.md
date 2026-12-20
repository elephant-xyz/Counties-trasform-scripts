# Pima County, AZ

What was mined for Pima (FIPS 04019), from which sources, and the code that did it.

| Data group | Source | Status |
|---|---|---|
| County, Sales, Tax | Assessor parcel detail feed (`AssessorSiteData/api/get/parceldetails`), one POST per parcel | Full run `full-20261128` paused at 68,152 of 444,698 parcels ready, 0 dead (see Blocker) |
| Parcel list (official count) | Assessor Tax Year 2027 Notice of Value roll (`Notice27.ZIP`, file date 2026-01-28) | 444,698 distinct parcels |
| Permits | Mined in a separate run; see the permits section of `docs/pima-sources.yaml` | Not in this folder |

Raw captures and processed parcel folders are in the prepare archive under
`s3://elephant-oracle-prepare/prepare/az/pima/` (`appraisal/properties/`, `appraisal/derived/properties/`).

## Layout

| Folder | Holds |
|---|---|
| `capture/` | The Oracle multi-request flows (tax year 2027, and 2026 for parcels the Assessor answers "invalid" for 2027) and the notice-roll download |
| `transform/` | The parcel transform (`data_extractor.js` and its mappings) and the seed builder |
| `pipeline/` | `heal_invalid.mjs`: re-fetches and re-sends invalid parcels during a run |
| `docs/` | Sources catalog and findings |
| `tests/`, `fixtures/` | The field-coverage proof for the transform and one parcel's capture, seed and output |

No Restate workflow of the Oracle runtime was changed for Pima, so there is no `workflows/` folder.
The flows run through the bundled runtime's `Parcel.process`.

## Settings

Nothing here holds a credential.

| Variable | Meaning |
|---|---|
| `PIMA_WORK_DIR` | Work folder for the notice-roll download |
| `ORACLE_RUNTIME` | The Oracle runtime folder (for `heal_invalid.mjs`) |
| `PIMA_JOB` | Run id, for example `full-20261128` |
| `PREPARE_URL_TEMPLATE_PIMA` | `https://www.asr.pima.gov/AssessorSiteData/api/get/parceldetails` |
| `PREPARE_METHOD_PIMA` | `POST` |
| `PREPARE_JSON_TEMPLATE_PIMA` | `{"parcel":"{source_identifier}","taxyear":2027}` |
| `CONCURRENCY_PREPARE_PIMA` | `24` (the scope cap below sets the real pace) |

Copy `capture/flow.json` to the runtime's `counties/pima/flow.json` and `transform/` to
`counties/pima/transforms/`.

## Runs

1. `capture/fetch_notice_roll.sh`: download the roll and clean it (Windows-1252, SQL Server footer lines).
2. `transform/build_seed.py <Notice27.clean.csv> seeds/pima.csv`: one row per parcel.
3. Pilot: `npm run enqueue -- --county pima --job pilot-20261128 --seed seeds/pima-pilot.csv --cap 6` (26 parcels across every use class), then the group pack (validate, hash, CAR, export tables).
4. Full run: enqueue `seeds/pima.csv` into scope `pima-appraisal`, then `npm run ramp -- --county pima --job <job> --levels 9,12,15 --interval 900`.
5. During the run, `pipeline/heal_invalid.mjs` re-fetches parcels whose 2027 response is `"invalid"` with the 2026 flow and re-sends them.
6. After the run: reconcile, assemble the County group, pack, upload, Atlas PR.

## Pacing

Measured on one laptop IP, every 15-minute sample clean (no challenges, no retries):

| Parcels at a time | Parcels per hour |
|---|---|
| 9 | about 15,500 |
| 12 | about 17,500 |
| 15 | about 14,000 |

12 at a time was the fastest clean level.

## Blocker

- The feed answers HTTP 520 to any request without a User-Agent, so the flow sends one. A health check must make the miner's exact request; a bare `curl` of the home page gets 520 even when the site is up.
- The site was down for every client from 2026-11-28 18:20Z to 2026-12-01.
- Since about 2026-12-02 02:00Z the feed returns 520 to the miner's declared User-Agent (`ElephantPimaMiner/1.0`) while the same request with a browser User-Agent returns 200. The run is paused, and the miner is not disguised as a browser.

## Reuse notes

- 66 to 94 parcels per run come back `"invalid"` for tax year 2027 but load for 2026.
- The transform keeps a mailing ZIP only when it is five digits and not `00000` (4 parcels had four-digit ZIPs).
- `county_name` and `county_jurisdiction` wait on a lexicon release; re-transform from the stored captures once it ships.
