# Pima County, AZ

What is being mined for Pima (FIPS 04019), from which sources, and the code that does it.

| Data group | Source | State |
|---|---|---|
| County (appraisal) | Assessor parcel details API, one POST per parcel | Full run of 444,698 parcels in progress; pilot 26 of 26 ready |
| Permits, unincorporated Pima | Accela Citizen Access `PIMA`, parcel search plus every detail page | First pass done: 189,072 parcels, 352,976 permits, 1,285 parcels to retry. Refresh of 126,035 parcels planned; see Known gaps |
| Permits, Oro Valley | SmartGov public portal, parcel page plus advanced search plus landing pages | All 20 cloud shards finished (23,562 parcel receipts); failed ones still to retry |
| Permits, Marana | CityView portal (current) | Harvested (full run plus repair runs) |

Pima has 8 permitting authorities. Tucson, Sahuarita, South Tucson and the two tribal
nations are covered in `docs/pima-county-findings.md` and `docs/pima-sources.yaml`.

## Layout

| Folder | Holds |
|---|---|
| `capture/permits/permit-profile.mjs` | Pima permit profile: authorities, sources, routing and pacing |
| `capture/permits/adapters/` | New runtime adapters: `accela-http.mjs` (Accela without a browser), `smartgov-http.mjs` (SmartGov parcel-first), `marana-cityview.mjs` |
| `transform/appraisal/` | Scripts-mode appraisal transform (`data_extractor.js`, `pimaUseCodes.js`) |
| `pipeline/appraisal/` | Capture flows (`flow.json`, `flow-taxyear2026.json`) and the coverage proof `coverage.mjs` |
| `pipeline/cloud-shards/` | Running one permit plan on many Fargate tasks, each with its own public IP |
| `workflows/` | Runtime files changed for Pima (see below) |
| `docs/` | Sources catalog and findings |
| `tests/`, `fixtures/` | Adapter tests and small captured pages (328 KB) |

## Runtime changes (`workflows/`)

Taken from the Oracle runtime in soofi-xyz-team-kit 0.203.0 (commit `0ef57e9e`). Each file
replaces `skills/use-oracle/runtime/<same path>`; `runtime-0.203.0.patch` is the full diff.
New adapters and the Pima profile also need `src/permits/adapters/index.mjs` and
`src/counties/permit-profiles.mjs` from this folder to be registered.

| Runtime path | Change |
|---|---|
| `bin/permit-backfill.mjs` | `--shard <index>/<count>` on execute |
| `src/permits/backfill-executor.mjs` | Shard filter on parcels; a shard never closes the checkpoint window |
| `src/permits/backfill-plan.mjs` | Plan digest covers only the plan's own jurisdictions, so editing one never invalidates another's finished work |
| `src/permits/backfill-state.mjs` | Guard calls serialized within a process; an expired lease still holding our token stays ours (machine sleep) |
| `src/permits/adapters/accela.mjs` | Header-named grid columns, records under the requested parcel, adaptive per-host pacer (429 pauses and doubles spacing), empty search never read as "no records" |
| `src/permits/adapters/index.mjs` | Registers the three new adapters |
| `src/permits/normalization.mjs` | Pima parcel identifier format (8 digits plus a digit or letter) |
| `src/counties/permit-profile.mjs`, `permit-profiles.mjs` | `pima-parcel` format, `http` transport, `applicationSections`, adapter keys `cityview` and `smartgov-http`; Pima registration |
| `tests/*.test.mjs` | Tests for the above, including disjoint shards |

## Cloud shards

A shard is `hash(candidate key) mod count`, the first 8 hex characters of the receipt file
name, so receipts already finished on one machine can be split among shards by file name
and are never mined twice.

1. Plan locally: `node bin/permit-backfill.mjs plan ...`; note the `planDigest`.
2. Upload `plan.json`, `properties.jsonl` and `checkpoints.json` to `s3://$BUCKET/<run>/inputs/`,
   and any finished receipts to `s3://$BUCKET/<run>/shards/<i>/_ledger/work/...`.
3. Build `Dockerfile` from the runtime folder (`docker buildx build --platform linux/arm64
   -f <this folder>/Dockerfile --build-context shard=<this folder> .`), push it to ECR and
   register `taskdef.json` with `ACCOUNT_ID` and `BUCKET` filled in. 1 GB ran out of memory
   on a large shard; 2 GB holds.
4. `launch-shard.sh <run> <i>` for each shard, then `watch-cloud.sh <run>`: it relaunches any
   unfinished shard without a task and stops when all finish or one needs a 4th relaunch.
5. `merge-shards.sh <run> <count> <local runs folder>` copies every shard's ledger down, then
   run `execute` once unsharded with the same plan to finalize and retry failures.

`cloud-shard.mjs` restores the shard's ledger from S3, runs execute with `--shard`, and
pushes changed files every 5 minutes and at exit. A run that dies restarts in place, up to
5 attempts.

| Variable | Meaning |
|---|---|
| `AWS_PROFILE`, `AWS_REGION` | Account the tasks run in |
| `ACCOUNT_ID`, `BUCKET` | For `taskdef.json` and the watcher |
| `CLUSTER` | ECS cluster (default `permit-shards`) |
| `SUBNETS` | Comma-separated public subnets |
| `PLAN_DIGEST`, `SHARD_COUNT` | The run's plan digest and shard count |

## Known gaps

The first Pima Accela pass saved permits without conditions, application fields (stories, units,
square feet), related contacts and lot or subdivision, and cut long inspection lists short.
`accela-http.mjs` now reads all of them; a refresh of every parcel with permits replaces those
records. The text of inspection comments sits on a page per inspection and is not captured.

## Pacing

Each task keeps a 3.5 s gap between requests, as on one machine. Measured: Pima Accela about
86 parcels an hour per task (about 4,300 an hour on 50). Oro Valley's SmartGov answers an
AWS WAF CAPTCHA when pushed; the adapter treats it as a block and pauses the host 15
minutes, never solving it.

## Reuse

- SmartGov: `bexar/capture/permits/smartgov/` searches by issue day. `smartgov-http.mjs`
  searches by parcel instead, for portals where a day search misses parcel links.
- Accela: `bexar/capture/permits/buildsa-accela/` exports CSV by date. `accela-http.mjs` goes
  parcel by parcel and reads every detail page.
- CityView: `dallas/capture/cityview_harvest.py` is street-seeded; `marana-cityview.mjs` is
  parcel-seeded.
