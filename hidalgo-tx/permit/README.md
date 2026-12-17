# hidalgo-tx permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs hidalgo-tx` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Edinburg EnerGov Self Service | energov | `elephant-xyz/county-scripts#104 hidalgo-tx/permit/hidalgo-tx-edinburg-energov.js` | `hidalgo-tx-edinburg-energov.config.json` | passed (3/3 validated) |
| City of McAllen Online Permit Portal (Accela) | accela | `elephant-xyz/county-scripts#104 hidalgo-tx/permit/hidalgo-tx-mcallen-accela.js` | `hidalgo-tx-mcallen-accela.config.json` | passed_partial (1/3 validated) |
| City of Weslaco EnerGov Self Service | energov | `elephant-xyz/county-scripts#104 hidalgo-tx/permit/hidalgo-tx-weslaco-energov.js` | `hidalgo-tx-weslaco-energov.config.json` | passed_partial (1/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `hidalgo-tx/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
