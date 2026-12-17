# guilford-nc permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs guilford-nc` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Guilford County Civic Access (EnerGov CSS) | energov | `elephant-xyz/county-scripts#104 guilford-nc/permit/guilford-nc-county-energov.js` | `guilford-nc-county-energov.config.json` | linked_noncounty_id (3/3 validated) |
| Greensboro Building Permits MapServer | arcgis | `elephant-xyz/county-scripts#115 guilford-nc/permit/guilford-nc-greensboro-arcgis.js` | `guilford-nc-greensboro-arcgis.config.json` | unlinked (0/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `guilford-nc/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
