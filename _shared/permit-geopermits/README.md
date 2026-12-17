# permit-geopermits

Reader for Schneider GeoPermits (county-scripts `permit/geopermits.js`): `input.json` is `GetAllWorkflowApplicationsAnonymous` filtered to one application number (`workflowApplications`). The anonymous answer has the parcel number but no site address, so the Seed (parcel id + address) cannot be built: permits are reported as unlinked.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler.
