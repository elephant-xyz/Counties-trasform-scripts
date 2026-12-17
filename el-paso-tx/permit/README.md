# el-paso-tx permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs el-paso-tx` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of El Paso NewCommercial permits layer | arcgis | `elephant-xyz/county-scripts#104 el-paso-tx/permit/el-paso-tx-el-paso-gis-new-commercial.js` | `el-paso-tx-el-paso-gis-new-commercial.config.json` | unlinked (0/3 validated) |
| City of El Paso NewResidential permits layer | arcgis | `elephant-xyz/county-scripts#104 el-paso-tx/permit/el-paso-tx-el-paso-gis-new-residential.js` | `el-paso-tx-el-paso-gis-new-residential.config.json` | unlinked (0/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `el-paso-tx/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
