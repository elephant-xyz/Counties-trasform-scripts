# Duval mortgages (Mortgage data group)

Flow per `mortgage-index-harvest` (team kit 0.219.2). Node 22.15+ (zstd), `ORACLE_RUNTIME` =
the team kit's `skills/use-oracle/runtime` with `npm ci` done. Findings and measurements:
`../docs/duval-mortgage-findings.md`.

Environment: `ORACLE_RUNTIME` (above); `MORTGAGE_DOCUMENTS_BUCKET` (the team's private
mortgage documents bucket, us-east-2) and `AWS_PROFILE` for step 2b; `ATLAS_GATEWAY`
(optional, default `https://ipfs.filebase.io`) for step 3.

| Step | Script | Output |
|---|---|---|
| 1. Index | `harvest-closings.mjs --from YYYYMMDD --to YYYYMMDD --out <run> [--window month]` | `windows/{mortgage,deed}/<from>-<to>.jsonl` + `.ready.json` (listed rows = portal Total, duplicates kept once, sha256); `.split.json` for halved windows; `years/<year>.ready.json` |
| 2a. Enrich (clerk) | `enrich-index.mjs --run <run> --sample N --seed S`, `--instruments a,b` or `--year YYYY [--workers N]` | `stage/documents/FL/duval/<year>/<instrument>/index.json` (`clerk` + `transaction`), `raw/detail/<year>/*.html.gz`, `enrich/<selection>.summary.json`, `enrich-failures.jsonl` (with reason) |
| 2b. Store (S3) | `store-index.mjs --run <run> [--dry-run]` | Back up the stored `index.json` to `index-backups/FL/duval/<year>/<instrument>/index.json`, then add `clerk` + `transaction`; download the PDF when none is stored |
| 2c. Read back | `verify-store.mjs --run <run>` | Counts: original keys kept, backups are originals, sections equal the staged copies |
| 3. Transform (link by the clerk parcel ID only) | `transform-mortgages.mjs --index-s3 [--instruments <run>/sample.json] --tables <Atlas tables CID> --cache <dir> --manifest <manifest.json> --out <run>/transform` | `groups/mortgage/<parcel>/data/…` (v5: Mortgage root `parcel_has_loan`, parcel → loan, lexicon PR #224; `loan_identifier` `12031:<instrument>` and `recording_date`, lexicon #223), `links/<instrument>.json` (S3 key + sha256 of each input), `transform-summary.json`, `review-sample.csv` |
| 4. Validate | `elephant-cli validate <run>/transform/groups/mortgage/<parcel>` | 0 error rows |

Full history: `../pipeline/run-mortgage-full.sh <job dir> [from] [to]` runs step 1 in the
background and step 2a year by year, newest first, as each year's windows are ready (env
`WORKERS`, default 8 measured sessions; on HTTP 403/429 it pauses and halves them). Steps
2b–4 run per year afterwards.

Stage 2 (IPFS) of a packed group: `../pipeline/upload_small_group.sh <pack dir>` (Filebase;
falls back to `bundle-tables-car.mjs` when Filebase refuses `tables.car`).

Matching rule: a mortgage is linked ONLY by the parcel ID in its own clerk metadata
(`clerk.parcelNumbers`); no closing deed, names, legal text or any other source. Atlas is read
only to find the property with that `parcel_identifier`. See the findings doc.

Field inventory for the findings: `inventory-fields.mjs --run <run>` (offline).
One-time repair: `relocate-backups.mjs --run <run>` moved backups written under the wrong
key before 2026-12-03 (copies only; nothing deleted).

Tests (offline, no `ORACLE_RUNTIME` needed):

```bash
node --test duval/tests/mortgage/*.test.mjs
```

`tests/mortgage/make-replay-fixture.mjs` rebuilds `fixtures/mortgage/replay/` (synthetic
Atlas tables and `index.json` files, one per decision path, plus the expected output) and
`make-detail-fixture.mjs` the parser fixture from one captured detail page.

Modules: `acclaim-client.mjs` (paced session, stops on 403/429, new session and one retry after 401), `clerk-parse.mjs`,
`atlas-tables.mjs` (Parquet + zstd; `fixture-tables.mjs` is its offline stand-in),
`atlas-records.mjs` + `dag-json.mjs` (seed and property rebuilt from tables, verified by CID),
`index-source.mjs` (transform inputs from S3 or a folder), `s3-keys.mjs` (bucket key layout). `atlas-archive.mjs` reads single archive blocks through
a gateway (not used by the transform).
