# moore-nc permits (Property Improvement)

Permit sources for this county, prepared by the county-scripts permit prepare scripts and turned into the lexicon **Property Improvement** data group by the shared handlers in `_shared/permit-<vendor>/` (built per source by `node _shared/permit-common/build.mjs moore-nc` into `handlers/<key>.js`).

| Source | Vendor | Script | Config | Result |
|---|---|---|---|---|
| Moore County Building Permits Issued reports | files | `elephant-xyz/county-scripts#104 moore-nc/permit/moore-nc-county-permits-issued-reports.js` | `moore-nc-county-permits-issued-reports.config.json` | recorded |

A permit is linked to a parcel only by the parcel number the source prints. Permits that cannot be linked are reported in `findings.md`, not invented.
