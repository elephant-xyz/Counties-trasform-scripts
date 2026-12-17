# Pinal County, AZ (FIPS 04021)

County data group from the Pinal County Assessor's parcel details page, run end to end with Elephant CLI 2
on three parcels on 2026-12-16 (due Dec 31). Minimal transform: only what the page states, mapped to
`property` and `lot`.

| Data group | Source | Result |
|---|---|---|
| County | Pinal County Assessor, `https://app1.pinal.gov/Search/Parcel-Details.aspx?parcel_ID=<id>` | 3 of 3 parcels validated, hashed and packed |

Details: [`docs/pinal-county-findings.md`](docs/pinal-county-findings.md); source and access notes:
[`docs/pinal-sources.yaml`](docs/pinal-sources.yaml).

## Layout

| Folder | Holds |
|---|---|
| `scripts/` | `data_extractor.js` (the transform) and four empty mapping scripts the scripts mode expects |
| `pipeline/run.sh` | seed → prepare → transform (`--embed-captures`) → validate → hash → validate CAR → export-tables |
| `fixtures/` | The seed CSV of the run and one parcel's page (`102132920`) |
| `docs/` | Findings and sources catalog |

## Run

The prepare request is the one in [`elephant-xyz/county-scripts`](https://github.com/elephant-xyz/county-scripts)
`pinal-az/county.js` (one GET per parcel); `elephant-cli prepare` sends it from the seed.

```bash
PINAL_WORK_DIR=<work dir> PINAL_SEED=<seed.csv> ELEPHANT_CLI=<elephant-cli 2> pinal/pipeline/run.sh
# optional: ATLAS_PAGE=<atlas checkout>/counties/AZ/pinal.json
```

| Variable | Meaning |
|---|---|
| `PINAL_WORK_DIR` | Work folder |
| `PINAL_SEED` | Seed CSV with the request and the situs address as the page prints it (see `fixtures/seed.csv`) |
| `ELEPHANT_CLI` | Elephant CLI 2, build `94db3af` or newer; tested with `230def2499599d59c0b9d2b04860d79d9571b38a` |
| `ATLAS_PAGE` | Optional Atlas page for `export-tables --atlas-page` |

One request at a time, one second between parcels. No robots.txt (404), no login, token or challenge on 2026-12-16.
