# Duval mortgages (Mortgage data group)

Flow per `mortgage-index-harvest` (team kit 0.219.2). Node 22.15+ (zstd), `ORACLE_RUNTIME` =
the team kit's `skills/use-oracle/runtime` with `npm ci` done. Findings and measurements:
`../docs/duval-mortgage-findings.md`.

Environment: `ORACLE_RUNTIME` (above); `MORTGAGE_DOCUMENTS_BUCKET` (the team's private
mortgage documents bucket, us-east-2) and `AWS_PROFILE` for step 2b; `ATLAS_GATEWAY`
(optional, default `https://ipfs.filebase.io`) for step 3.

| Step | Script | Output |
|---|---|---|
| 1. Index | `harvest-closings.mjs --from YYYYMMDD --to YYYYMMDD --out <run>` | `windows/{mortgage,deed}/<day>-<day>.jsonl` + `.ready.json` (rows = portal Total, sha256) |
| 2a. Enrich (clerk) | `enrich-index.mjs --run <run> --sample N --seed S` or `--instruments a,b` | `stage/documents/FL/duval/<year>/<instrument>/index.json` (`clerk` + `transaction`), `raw/detail/*.html.gz` |
| 2b. Store (S3) | `store-index.mjs --run <run> [--dry-run]` | Enrich the stored `index.json` (backup first) or download the PDF |
| 3. Transform | `transform-mortgages.mjs --index-dir <run>/stage/documents --tables <Atlas tables CID> --manifest <manifest.json> --cache <dir> --out <run>/transform` | `groups/mortgage/<parcel>/data/…`, `links/<instrument>.json`, `transform-summary.json`, `review-sample.csv` |
| 4. Validate | `elephant-cli validate <run>/transform/groups/mortgage/<parcel>` | 0 error rows |

Modules: `acclaim-client.mjs` (paced session, stops on 403/429), `clerk-parse.mjs`,
`atlas-tables.mjs` (Parquet + zstd), `atlas-records.mjs` + `dag-json.mjs` (seed and property
rebuilt from tables, verified by CID). `atlas-archive.mjs` reads single archive blocks through
a gateway (not used by the transform).
