# san-diego-ca permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs san-diego-ca` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| San Diego County Accela Citizen Access (LUEG-PDS) | accela | `elephant-xyz/county-scripts#102 san-diego-ca/permit/san-diego-ca-county-accela.js` | `san-diego-ca-county-accela.config.json` | unlinked (0/3 validated) |
| San Diego County PDS Building Permits (open data) | socrata | `elephant-xyz/county-scripts#102 san-diego-ca/permit/san-diego-ca-county-socrata.js` | `san-diego-ca-county-socrata.config.json` | linked_noncounty_id (3/3 validated) |
| City of San Diego Development Permits (Approvals Issued, yearly CSV) | files | `elephant-xyz/county-scripts#117 san-diego-ca/permit/san-diego-ca-san-diego-csv.js` | `san-diego-ca-san-diego-csv.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `san-diego-ca/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
