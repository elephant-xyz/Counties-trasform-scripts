# Collin County, TX (FIPS 48085)

Scripts that mined Collin County and published its `county` and `property_improvement`
groups to Atlas (elephant-xyz/atlas #212, #245, #272). Run data is not here: the
downloads and everything built from them are archived in `s3://elephant-oracle-prepare`
under `prepare/tx/collin/` (see the team kit's `skills/use-oracle/reference/prepare-archive.md`).

Paths are relative to this folder, and the scripts expect run data under `run/data/`
(git-ignored here). Credentials come from the environment only.

## Layout

| Folder | What |
|---|---|
| `collin-sources.yaml` | Source catalog: appraisal, GIS, permit portals per jurisdiction, licensing |
| `run/fetch-roll.mjs`, `run/fetch-gis.mjs`, `run/fetch-permits.mjs` | Collin CAD open-data roll, GIS parcels and CAD permit feed (paged, resumable, with receipts) |
| `run/load-tx-comptroller.py` | TX Comptroller franchise-tax snapshot for the identity baseline |
| `adapter/`, `scripts/run-transform.mjs`, `run/process-*.mjs` | Transform from CAD rows to lexicon groups (`county`, `property_improvement`) |
| `run/load-*.mts` | Load chunks and permits into the query DB |
| `portals/` | City permit portals: `energov.py` + `harvest-energov-lists.py` (Allen, Prosper, Princeton, McKinney), `harvest-etrakit.py` (Frisco), `harvest-mygov.py` (Celina, Melissa, Lavon, ...), `harvest-civicgov.py`, `harvest-dallas-opendata.py`; `link-city-permits.py` links permits to CAD properties; `build-pi-v2..v4.py` build `property_improvement` inputs |
| `run/bin/` | Plano/McKinney bulk prep, EnerGov re-link, Plano link measurement, seed subset streaming |
| `publish/scripts/` | Filebase publish (S3 `import=car`, table parts re-add, tables-full CAR merge, archive CAR add, read-back), and `archive-collin.sh` for the prepare-bucket archive |
| `tests/`, `fixtures/`, `lexicon/` | Transform and permit tests with sampled CAD fixtures and cached lexicon schemas |
| `portals/PROBE-NOTES.md`, `portals/HARVEST-SUMMARY.md`, `PUBLICATION-PLAN.md` | Findings: portal probes, harvest counts, publication plan |

## Notes

- McKinney EnerGov blocks non-US traffic; it was harvested from a US machine. The
  `pi4-publish*.sh` scripts stream build outputs from that machine over SSH
  (`STUDIO_HOST=user@host`) so Filebase credentials stay on the publishing machine.
- EnerGov anonymous search caps at 10,000 results per keyword; `harvest-energov-lists.py`
  splits by permit-number tokens (`HTE-Permit-YY`, `<PREFIX><YEAR>`) and reads each
  ascending and descending.
- McKinney's `MainParcel` is the Collin CAD `geoid`; `link-city-permits.py` maps it to the
  CAD property id through the roll, then falls back to a unique situs address + ZIP.
