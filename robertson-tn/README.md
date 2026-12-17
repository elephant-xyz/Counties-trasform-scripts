# Robertson County, TN (FIPS 47147)

County data group from the county's public ArcGIS parcel layer, through the shared engine in
[`_shared/arcgis-parcel`](../_shared/arcgis-parcel/README.md). Tested with Elephant CLI 2 on three parcels on
2026-12-16/17: 2 of 2 parcels prepared, transformed and validated, hashed and packed (CAR validated).

| Data group | Source | Prepare script |
|---|---|---|
| County | `https://tnmap.tn.gov/arcgis/rest/services/ENVIRONMENTAL/COMPTROLLER_OLG_LANDUSE/MapServer/2/query` | `elephant-xyz/county-scripts` `robertson-tn/county.js` (one GET per parcel) |

| Path | Holds |
|---|---|
| `config.arcgis-parcel.json` | Which layer field holds which value |
| `scripts/` | Generated `data_extractor.js` (do not edit), `address-repair.js`, four empty mapping scripts |
| `pipeline/run.sh` | seed → prepare → transform (`--embed-captures`) → validate → hash → CAR validate |
| `fixtures/` | The test's seed CSV and one parcel's layer answer |
| `docs/` | Findings |

```bash
ELEPHANT_CLI=<elephant-cli 2> robertson-tn/pipeline/run.sh <work dir>
```

Publishes nothing: no upload, no IPNS, no Atlas page.
