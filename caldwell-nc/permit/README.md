# caldwell-nc permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs caldwell-nc` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Caldwell County Residential Building Permits 2010-2025 (WPCOG ArcGIS) | arcgis | `elephant-xyz/county-scripts#104 caldwell-nc/permit/caldwell-nc-wpcog-residential-permits.js` | `caldwell-nc-wpcog-residential-permits.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (county-scripts `caldwell-nc/county.js`), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.
