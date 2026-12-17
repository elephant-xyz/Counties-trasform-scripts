# comal-tx permits (Property Improvement)

Permit sources for this county from the permit catalog (`access_status: active`), tried by lane P3a. Tested sources are prepared by their county-scripts permit prepare script and turned into the lexicon **Property Improvement** data group by the shared handler `_shared/permit-<vendor>/vendor.js` (built by `node _shared/permit-common/build.mjs comal-tx` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of New Braunfels Building Permits public search | custom | `elephant-xyz/county-scripts#136 comal-tx/permit/comal-tx-new-braunfels-publicsearch.js` | `comal-tx-new-braunfels-publicsearch.config.json` | passed_partial (1/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (`parcelPattern`, from county-scripts `<county>/county.js` idPattern), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout of county-scripts scripts/p3a-permit-1> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
