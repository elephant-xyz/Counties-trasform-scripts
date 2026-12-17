# Tarrant County, TX: mining scripts (recovered)

Scripts that produced the first Tarrant County publishes in Atlas:

- County group: `elephant-xyz/atlas` pull request 160 (commit written 2026-11-22, merged 2026-11-23).
- Permits (Fort Worth and Arlington): `elephant-xyz/atlas` pull request 165 (merged 2026-11-24).

Later Tarrant permit publishes (2026-11-28 and 2026-12-01, 14 more cities) used other scripts that are not here.

## Where the files came from

The download and join scripts were never committed and their folder was deleted. They were rebuilt on 2026-12-02
from the text saved in the mining session records. The transforms and findings were copied from the archived
`prismteam-ai/county-repair-job` repository.

| File | Origin | As run? |
|---|---|---|
| `capture/tarrant-tx/fetch.mjs` | session record, written 2026-11-13 | only saved version; no later edit found |
| `capture/permits/fetch-arcgis.mjs` | session record, written 2026-11-15 | version in place for the 2026-11-16 Tarrant fetch; a 2026-11-30 change for another county is not included |
| `capture/permits/live-check-arcgis.mjs` | session record, 2026-11-15 | only saved version |
| `pipeline/tarrant-tx/convert-full.sh` | session record, 2026-11-13 | two fixed machine paths replaced by `SLOT_DIR` and `REPAIR_JOB_ROOT` |
| `pipeline/tarrant-tx-permits/prepare-join.py` | session record, 2026-11-16 | fixed machine path replaced by `REPAIR_JOB_ROOT` |
| `pipeline/tarrant-tx-permits/permits-config.json` | session record, 2026-11-16 | only saved version |
| `pipeline/permits/run-convert.mjs`, `check-permits.mjs` | copy still on disk | includes edits made after the Tarrant run (see below) |
| `pipeline/permits/address-join/addr.py`, `geo.py`, `tarrant.py` | copy still on disk | `addr.py` includes later edits; `tarrant.py` fixed machine path replaced by `REPAIR_JOB_ROOT` |
| `transform/tarrant-tx/transform.mjs` | `county-repair-job` repository | unchanged |
| `transform/tarrant-tx-permits/transform.mjs` | `county-repair-job` repository | unchanged |
| `docs/tarrant-county-findings.md`, `docs/tarrant-permits-findings.md` | `county-repair-job` repository | unchanged |
| `docs/tarrant-sources.yaml` | regenerated from the recorded generator text, 2026-11-13 | text unchanged |
| `docs/county-repair-job-config-entries.json` | `config/counties.json` and `config/transforms.json` entries | unchanged |

Edits made after the Tarrant run that the on-disk copies carry:

- `check-permits.mjs`: a missing county parcel table is recorded as "not checked" instead of failing.
- `addr.py`: unit pattern also accepts `RM` and `:`/`#`; a comma-separated address keeps its street part.
- `tarrant.py`: reads polygon rings from either `rings` or `geometry.rings`.

Not recovered: the downloaded source files, the converted output, and `repair/tarrant-tx/readiness.json` (a
check result, not a script).

Checked on 2026-12-02: every `.mjs` passes `node --check`, every `.py` compiles, the shell script and JSON parse.
The scripts were **not re-run**, so nothing here proves they still reproduce the published data.

## Order they ran in

Paths are the ones the scripts expect inside a `county-repair-job` checkout (`REPAIR_JOB_ROOT`):
`capture/tarrant-tx` was `repair/tarrant-tx`, `capture/permits` and `pipeline/permits` were `repair/permits`,
`pipeline/tarrant-tx-permits` was `repair/tarrant-tx-permits`, `transform/*` was `transforms/*`.

County group:

1. `node repair/tarrant-tx/fetch.mjs download` (Tarrant Appraisal District bulk files)
2. `node repair/tarrant-tx/fetch.mjs parcels` (parcel polygons, 349 pages)
3. `node repair/tarrant-tx/fetch.mjs pack` (one row per account, `source/full/rows.ndjson.gz`)
4. `repair/tarrant-tx/convert-full.sh` (runs `node convert.mjs tarrant-tx --full` with `transforms/tarrant-tx/transform.mjs`)

Permits:

1. `node repair/permits/fetch-arcgis.mjs` for the Fort Worth and Arlington layers named in
   `docs/tarrant-permits-findings.md`
2. `python3 repair/tarrant-tx-permits/prepare-join.py` (matches permits to accounts, `source/joined.ndjson.gz`)
3. `node repair/permits/run-convert.mjs` with `permits-config.json` and `transforms/tarrant-tx-permits/transform.mjs`
4. `node repair/permits/check-permits.mjs`

`convert.mjs` and the publish scripts belong to the `county-repair-job` engine and are not copied here.

## Sources

See `docs/tarrant-sources.yaml` and the two findings files for URLs, counts, licence notes and decisions.
No credentials are needed: every source is a public download.
