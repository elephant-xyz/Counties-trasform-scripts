# permit-hernando-legacy

Reader for the Hernando County FL Building Division PropertyView (county-scripts `hernando-fl/permit/hernando-fl-county-legacy.js`, per parcel): `input.html` is the parcel page for one appraiser Key Number with every page of its permit grid. Rows are the grid's permits; the request names a parcel, so the pipeline reads the first (newest) row. Parcel and site address are the page's own; the grid's unlabelled Date column is not mapped.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler. HTML is read with a small tag-stripping reader (`pageLines`, `byId`) in this file: the generated handler is imported without node_modules.
