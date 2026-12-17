# Denton County, TX

What was mined for Denton (FIPS 48121), from which sources, and the scripts that did it.

| Data group | Source | Result |
|---|---|---|
| County, Sales, Tax | Denton Central Appraisal District (DCAD) certified and nightly exports, county GIS | 379,847 properties (Atlas PRs 239, 252, 255) |
| Permits | DCAD permit history plus every city portal (eTRAKiT, EnerGov, MyGov, CityView, MGO, iWorQ, GovQA, ArcGIS, open data) | 1,305,330 permits on 309,853 properties (Atlas PRs 179, 239, 252, 262, 273) |

Raw downloads are not committed. They are in the prepare archive
`s3://elephant-oracle-prepare/`, one capture per download.

## Layout

| Folder | Holds |
|---|---|
| `capture/` | One folder per permit portal vendor or city: probes, harvesters and the snapshot builders that turn a harvest into rows linked to DCAD accounts. `capture/gap-sources/` holds the smaller cities; `capture/gap-sources/plano-etrakit/plano_applied_by_day.js` is the browser loop used for Plano's eTRAKiT export. |
| `transform/` | DCAD and permit transforms to lexicon records, the all-source permit merge (`merge/`), and the relink of permits to a single account (`relink/`). |
| `gap-data/` | County gap tables: legacy DCAD extracts, GIS joins, tax units, rates and levy estimates. |
| `pipeline/` | Publish chains (validate, hash, CAR, Filebase upload, Atlas PR) and the Persist load start and status scripts. |
| `docs/` | Sources catalog (`denton-sources.yaml`), county findings and per-portal findings (`docs/findings/`). |

No Restate workflow of the Oracle runtime was changed for Denton. These are the standalone scripts the runs used.

## Settings

- Paths are written relative to the work folder `~/oracle-jobs/tx-denton` (`$HOME/oracle-jobs/tx-denton` in shell scripts). Change it to yours.
- Nothing here holds a credential. Filebase keys come from `publish/.env`, which is not committed. The Persist load scripts ask for the System API key at a prompt and read the account URL from `SYSTEM_URL`.
- Tools: Python 3, Node 22, `duckdb`, `elephant-cli` (and Elephant CLI 2 for `run-cli2.permits-template.sh`).

## Runs

1. County: `transform/denton-dcad-transform.py` (then `gap-data/denton-dcad-transform-v05*.py` for the later versions) over the DCAD export; `gap-data/` builds the gap tables for accounts the certified export misses.
2. Permits, per portal: probe, harvest, then `build_snapshot*.py` in each `capture/` folder writes rows linked to exactly one DCAD account.
3. `transform/merge/merge.py` merges every snapshot with DCAD permits, de-duplicates, and `transform/denton-merged-permits-transform.py` writes the lexicon records.
4. `pipeline/*-chain.sh` / `*-resume.sh`: validate, hash, build the CARs, upload, warm the gateway, open the Atlas PR.
5. After merge: `pipeline/start-persist-load*.sh`, then `check-persist-load*.sh`.

## Reuse notes

- Link a permit only when exactly one account matches; keep cleared and blocked parcels in the denominator.
- Plano eTRAKiT is behind Cloudflare (429 with Retry-After about 60 s per IP). About 1 s between searches stays under the limit (the loop waits 1,000 ms).
- eTRAKiT exports cap at 500 rows: search one day at a time.
- The publish chain's `warm()` ignores curl exit codes, so a timeout logs as 200. Re-warm with an exit-code check.
- In zsh, write `${BR}` in a fetch refspec: `$BR:r` is a zsh modifier.
- Owner, applicant and contact names are never written to the output.
