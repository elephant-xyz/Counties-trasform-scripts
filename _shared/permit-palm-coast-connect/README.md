# permit-palm-coast-connect

Reader for the City of Palm Coast FL permit page (county-scripts `flagler-fl/permit/flagler-fl-palm-coast-connect.js`): `input.html` is `/building/details/<permit>`. Read: Permit #, Type, Status, Date Issued, Address (city Palm Coast), Parcel Number, Contractor, Job Description.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler. HTML is read with a small tag-stripping reader (`pageLines`, `byId`) in this file: the generated handler is imported without node_modules.
