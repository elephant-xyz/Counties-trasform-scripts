# cherokee-ga permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs cherokee-ga` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Woodstock Monthly Permit Listing | files | `elephant-xyz/county-scripts#100 cherokee-ga/permit/cherokee-ga-woodstock-monthly-permit-listing.js` | `cherokee-ga-woodstock-monthly-permit-listing.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints, or, where a config has `parcelLookup`, by a street line that matches exactly one parcel's site address in the county parcel layer. Permits that cannot be linked are reported in `findings.md`, not invented.
