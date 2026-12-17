# district-of-columbia-dc permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs district-of-columbia-dc` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| DC Building Permits (ArcGIS) | arcgis | `elephant-xyz/county-scripts#100 district-of-columbia-dc/permit/district-of-columbia-dc-dob-arcgis.js` | `district-of-columbia-dc-dob-arcgis.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints, or, where a config has `parcelLookup`, by a street line that matches exactly one parcel's site address in the county parcel layer. Permits that cannot be linked are reported in `findings.md`, not invented.
