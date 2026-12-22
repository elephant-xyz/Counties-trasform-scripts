# nueces-tx permits (Property Improvement)

Permit sources for this county from the permit catalog (`access_status: active`), tried by lane P3a. Tested sources are prepared by their county-scripts permit prepare script and turned into the lexicon **Property Improvement** data group by the shared handler `_shared/permit-<vendor>/vendor.js` (built by `node _shared/permit-common/build.mjs nueces-tx` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| City of Corpus Christi monthly permit history reports | files | - | `nueces-tx-corpus-christi-permit-reports.config.json` | recorded |
| City of Corpus Christi Dynamic Portal (Infor Rhythm) | custom | - | `nueces-tx-corpus-christi-rhythm.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints, in the county's own parcel id format (`parcelPattern`, from county-scripts `<county>/county.js` idPattern), or, when the config has `parcelLookup`, by a single exact site-address match in the county parcel layer that county.js reads. Permits that cannot be linked are reported in `findings.md`, not invented.
