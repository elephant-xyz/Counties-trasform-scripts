# fairfax-va permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs fairfax-va` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Fairfax County PLUS Accela Citizen Access | accela | `elephant-xyz/county-scripts#100 fairfax-va/permit/fairfax-va-county-plus-accela.js` | `fairfax-va-county-plus-accela.config.json` | recorded |
| Fairfax County Building Records PLUS (ArcGIS) | arcgis | `elephant-xyz/county-scripts#100 fairfax-va/permit/fairfax-va-county-plus-arcgis.js` | `fairfax-va-county-plus-arcgis.config.json` | passed (3/3 validated) |

A permit is linked to a parcel only by the parcel number the source prints, or, where a config has `parcelLookup`, by a street line that matches exactly one parcel's site address in the county parcel layer. Permits that cannot be linked are reported in `findings.md`, not invented.

Run the test: `COUNTY_SCRIPTS=<checkout> ELEPHANT_CLI=<elephant-cli> sh pipeline/run.sh` (see the header of `pipeline/run.sh`). Each fixture under `fixtures/<key>/` is one saved permit: `row.json` (the request) and its capture.
