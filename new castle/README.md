# New Castle County, DE

What was mined for New Castle, from which sources, and the scripts that did it.

| Data group | Source | Result (published 2026-12-02) |
|---|---|---|
| County | County GIS (gis.nccde.org): Parcels, unit layers, Structures, address points, zoning, property class, historic districts, building records; FEMA flood hazard layer | 219,332 properties (203,894 parcels and 15,438 condominium, mobile-home and other units), 179,478 structures, 1,282,218 layouts, 218,046 with zoning, 217,944 with a flood record |
| Permits (`property_improvement`) | County GIS permit layers, CustomMaps/Permits/MapServer 0 to 11 | 421,178 permits on 118,570 properties |

Atlas PR: elephant-xyz/atlas#268. A new permits group, with the town permits (424,264 permits on 121,024 properties), is in elephant-xyz/atlas#276, open on 2026-12-03: CAR root `baguqeeraklblhfprsltdt4dh43oshbhatzvyk53nvxkdywnht4moolqfxdoa`, tables root `baguqeeras56nlvzpndttjafdd74s2cbe5cnmkorrqs7egm22h62rktgloleq`.

| Group | CAR root | Tables root |
|---|---|---|
| County | `baguqeeradpf7ne3r5psamcaqddxmeusazz7ugf7elxn7q6yowbzowtcab6rq` | `baguqeera2i33mgyvn4sbwv5qc6pjecpx4dli2nipqiq3zu4bnlle6eav7qaa` |
| Permits | `baguqeerah276bes4g47yxjnikrypoxrov6uvj6l4jlbjfxwn4fi3wsxhy5ta` | `baguqeera6ggjcnlyxjwf4u72afuhheanp5wqfpp5kh6fumhd2vku6w2ydjga` |

Raw captures and outputs: `s3://elephant-oracle-prepare/prepare/de/new-castle/` (47 captures: each layer as `bulk`, CARs and tables under `publish/derived`).

## Layout

| Folder | Holds |
|---|---|
| `capture/` | `fetch.mjs`: every layer, page by page, each page saved with a receipt |
| `transform/` | `county/` (parcels, units, buildings, address points, zoning, class, flood) and `permits/`, plus the shared `engine.mjs` and `permits-common.mjs` |
| `pipeline/` | `convert-chain.sh` (transform, hash, CAR validate, export tables), `convert-json.mjs`, `flatten.mjs`, `archive-prepare.py`, `transforms.json` |
| `docs/` | Sources catalog and findings |
| `tests/`, `fixtures/` | `tests/smoke.sh` runs both transforms on a few real rows of every layer |

No Restate workflow of the Oracle runtime was changed for New Castle, so there is no `workflows/` folder.

## Settings

Nothing here holds a credential.

| Variable | Meaning |
|---|---|
| `NEW_CASTLE_WORK_DIR` | Work folder: `source/` (captures), `new-castle-de/` and `new-castle-de-permits/` (outputs) |
| `ELEPHANT_CLI` | Path to Elephant CLI 2 (default `~/.local/elephant-cli-2/elephant-cli`) |
| `AWS_PROFILE` | A profile with write access to `elephant-oracle-prepare`, for `archive-prepare.py` |

## Run

Node 22 and Elephant CLI 2 (build 94db3af).

1. `node capture/fetch.mjs`: all 37 layers, one request at a time 1.5 s apart, about 75 minutes. Resumable: a page is reused only when its recorded URL is identical.
2. `pipeline/convert-chain.sh county`, then `pipeline/convert-chain.sh permits`. The county transform needs a 12 GB heap.
   Town permits first, when wanted: `python3 -I capture/smyrna.py harvest|parse <dir>`, the team kit's `permit-bulk collect --collector arcgis-layer` for the state layer, `node transform/permits/town-rows.mjs`, then `permit-bulk snapshot --out $NEW_CASTLE_WORK_DIR/source/town-permits` (`--include` the `de-ospc-*` sources to add the state layer).
   Wilmington (in progress, not in the published group): `python3 -I capture/wilmington.py list|details <dir> <parcel ids file>`, then `parse <dir>`.
3. `node pipeline/convert-json.mjs new-castle-de` and `new-castle-de-permits`.
4. Upload and Atlas page: the shared publish step of `prismteam-ai/county-repair-job` (not county-specific, so not copied here; that repository is archived).
5. `python3 pipeline/archive-prepare.py --upload`: the prepare archive, in the team kit's layout (same capture IDs as `npm run archive -- upload`).

## Reuse notes

- **ArcGIS MapServer layers.** `capture/fetch.mjs` pages with `resultOffset` on a unique order. `ESRI_OID` repeats on Parcels/0; order by `NEW_OID,PRCLID`.
- **Units without a polygon.** Suffixed parcel IDs (10 digits plus a 5-character suffix) come from address points (4), unit properties (5) and mobile lots (7), first match wins.
- **Point-in-polygon enrichment.** Zoning and FEMA flood zone are taken at each property's address point (`transform/county/locations.mjs`, `enrich.mjs`).
- **FEMA flood hazard layer.** `DFIRM_ID LIKE '<county FIPS>%'` on NFHL layers 28 and 3 works for any county.
- **Permits.** Layer 3 is the full history; the other layers are subsets, deduplicated by permit number into it.

## State of these scripts

They are the scripts as they ran, with their paths moved to `NEW_CASTLE_WORK_DIR`. After that change, `tests/smoke.sh` passes and `archive-prepare.py` reproduces the 40 capture IDs already in the archive. `capture/fetch.mjs` and `pipeline/convert-chain.sh` are syntax-checked only.
