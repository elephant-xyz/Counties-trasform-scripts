# new-hanover-nc permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs new-hanover-nc` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| New Hanover County COAST (Tyler EnerGov) | energov | `elephant-xyz/county-scripts#104 new-hanover-nc/permit/new-hanover-nc-county-coast-energov.js` | `new-hanover-nc-county-coast-energov.config.json` | linked_noncounty_id (3/3 validated) |
| New Hanover County Building Permits map service | arcgis | `elephant-xyz/county-scripts#104 new-hanover-nc/permit/new-hanover-nc-county-gis-permits.js` | `new-hanover-nc-county-gis-permits.config.json` | passed_partial (2/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `new-hanover-nc/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
