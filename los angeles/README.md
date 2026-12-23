# Los Angeles County, CA (FIPS 06037): mining scripts

Public, free sources only. No CAPTCHA or bot-check bypass, no records requests, no purchases. Keys are typed at a hidden prompt.
Followed soofi-xyz-team-kit Oracle rules 0.220.2.

## Sources and state on 2026-12-04

| Data | Source | State |
|---|---|---|
| County, Tax | Assessor parcel-detail JSON | 2,195,933 properties published. 237,673 parcels the first seed left out (mostly no street address) are being read |
| Sales history | Assessor ownership-history JSON (full history), public parcel layer (last sale of 2,433,388 parcels) | Layer read in full, history being read |
| Permits | City of Los Angeles, EPIC-LA and about 25 city sources, see `docs/los-angeles-sources.yaml` | 577,596 properties built and validated from the first six sources. The other cities are being read |
| Mortgage | Registrar-Recorder | Blocked: no online access to records or indexes |

## Folders

- `capture/assessor/`: `bulk-parcels.py` (ArcGIS layer, OBJECTID windows) and `assessor-harvest.mjs` (missing parcels, then sale history; 4 requests at a time, resumable)
- `capture/permits/`: `la-city-collect.mjs` (one collector for EdgeSoft, HDL, OnBase, eTRAKiT, Laserfiche and Long Beach; run with `run-city.sh`), `accela-date-window.mjs` with `accela-harvest-all.mjs` (Accela cities, one request at a time), City of Los Angeles and EnerGov downloads, Burbank and Glendale monthly report parsers, `ocr.swift` (macOS text recognition for report PDFs with scrambled fonts)
- `transform/appraisal/`: assessor JSON to lexicon
- `transform/permits/`: `prepare_rows.py` and `prepare_cities.py` (raw rows to the kit's prepared rows), identity files, snapshot run, `write_progress.py`
- `pipeline/`: parallel run, reconciliation, archive build and upload

## Reuse notes

- `accela-date-window.mjs` is a collector for the kit's `skills/use-oracle/runtime/src/permits/bulk/` folder: run it from there.
- A permit repeated across an Accela page break is not a repeated page: follow the printed "Showing N-" position.
- Accela date windows at the result cap split by type.
- The assessor answers 404 "Parcel not found." for retired parcels: record it, do not retry. `LastSaleAmount` 9 in the public layer is a placeholder, the history endpoint has the price.
- The eTRAKiT export has line breaks inside CSV fields.

Data and logs are in `s3://elephant-oracle-prepare/prepare/ca/los-angeles/`. Scripts expect the job folder layout `<job>/runtime/data/artifacts/...` under `$HOME/oracle-jobs/ca-los-angeles`.
