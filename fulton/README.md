# Fulton County, GA

What was mined for Fulton (FIPS 13121), from which sources, and the scripts that did it.

| Data group | Source | Result |
|---|---|---|
| County, Sales, Tax | Fulton County open data (earlier run, Atlas PRs 184 and 193) | 373,793 properties |
| Permits | Each city's open ArcGIS layers, ArcGIS Online items and the Roswell EnerGov search API | 228,295 permits on 79,854 properties (Atlas PR 246, loaded into Persist 2026-12-01) |

Raw downloads are in the prepare archive under
`s3://elephant-oracle-prepare/prepare/ga/fulton/` (`permits-<city>/bulk/`, `gis-parcels/bulk/`,
`gis-address-points/bulk/`, `gis-county-boundary/bulk/`), one capture per download.

## Layout

| Folder | Holds |
|---|---|
| `capture/` | Layer and item dumpers, the layer list, and the Roswell EnerGov harvesters with their request template |
| `transform/` | Linking permits to parcels, rebuilding the permit group on top of the published one, CID helpers |
| `pipeline/` | Tables CAR, privacy scan, Filebase read-back and Persist checks |
| `docs/` | Sources catalog (`fulton-sources.yaml`) and findings |

No Restate workflow of the Oracle runtime was changed for Fulton. The runs used the
standalone scripts below, so there is no `workflows/` folder. There are no fixtures: the
captures are in the prepare archive.

## Settings

The scripts take a work folder `W` as their first argument and read and write inside it.
Nothing here holds a credential.

| Path in `W` | Holds |
|---|---|
| `gis/taxparcels.jsonl`, `gis/addrpoints.jsonl`, `gis/counties.json` | Fulton tax parcels, address points and the county boundary (`capture/layer_dump.py`) |
| `relink/layers.json`, `relink/jobs.json` | Copies of `capture/layers.json` and `capture/layer-jobs.json` |
| `relink/raw/NN.jsonl` | One dump per permit layer (`capture/layer_dump.py`, driven by `layer-jobs.json`) |
| `ros/roswell.jsonl` | Roswell EnerGov search results (`capture/roswell_energov_*.py`, run inside `W/ros/`) |
| `v4/`, `v4t/` | The previously published permit archive (root block and shard CARs) and its tables |
| `ct/` | Tables exported from the published County group (`elephant-cli export-tables`) |
| `work/`, `out*/` | Intermediate files and build output |

The Persist checks read `PERSIST_GREMLIN_FUNCTION` (the System product-call Lambda name) and `PERSIST_REGION`.

Tools: Python 3, Node 22, `duckdb` on `PATH`, `elephant-cli` for validate, hash and export.

## Runs

Permits (second publication, on top of the first):

1. `capture/agol_item_layers.py <item id> …`: list the layers and counts behind an ArcGIS Online item, to find permit layers.
2. `capture/layer_dump.py <layer> <oid field> <page size> <fields> <out>` for each line of `capture/layer-jobs.json`, and for the two county GIS layers. Pages by `resultOffset`; each row keeps the page it came from.
3. Roswell: `capture/roswell_energov_harvest.py` (sorted by issue date), then `roswell_energov_by_year.py` and `roswell_energov_resort.py` to read past the 10,000-result cap from other sort orders and year windows. 1 request per second.
4. `transform/extract_v4.mjs`: read the published permit archive, verify every block, one line per property.
5. `transform/link.py`: Atlanta 2019–2021 CSV (ArcGIS Online item `655f985f43cc40b4bf2ab7bc73d2169b`) linked by exact address within Atlanta's tax districts.
6. `transform/relink.py`: rebuild records the first run left unlinked, from the layer dumps, and relink them (parcel number, unique 14-character parcel prefix, or an exact address that matches one parcel in the source's own city). Field mapping per layer is learned from the records already published from that layer.
7. `transform/prep_county.mjs`, then `transform/build.mjs <W> <out>`: build the permit group. Properties with no new permit keep their published blocks byte for byte; new properties are rebuilt from the County tables and checked against the published CIDs.
8. `elephant-cli` validate, hash and export tables, then `pipeline/tables_car.mjs` for one CAR holding the tables and the archive.
9. `pipeline/owner_scan.mjs`: confirm no owner, applicant or contact name reached the output.
10. Upload to Filebase, then `pipeline/readback.mjs <W> <gateway> <out dir>` to check the root, shards, random blocks and table parts by CID.
11. After the Persist load: `pipeline/persist_tax_hash.mjs` and `pipeline/persist_find_missing_tax.mjs` compare tax vertices in Persist with the staged batches (read-only Gremlin through the System product-call Lambda).

`transform/unlinked_report.py` counts why permits did not link (no parcel, several parcels, no address).

## Reuse notes

- ArcGIS layers: count first; a round count (10,000, 5,000) is a search cap, so read the rest in reverse order.
- Link only when exactly one parcel matches, and only inside the issuing city's tax districts. Atlanta parcel numbers in permit layers often carry only the first 14 characters.
- EnerGov's search caps at 10,000 results per query: use several sort orders and year windows and de-duplicate on `CaseId`.
- Owner fields are never read or written; `owner_scan.mjs` checks the output.
