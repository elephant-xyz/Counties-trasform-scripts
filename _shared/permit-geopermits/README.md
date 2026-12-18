# permit-geopermits

Reader for Schneider GeoPermits (county-scripts `permit/geopermits.js`): `input.json` is `GetAllWorkflowApplicationsAnonymous` filtered to one application number (`workflowApplications`). The anonymous answer has the parcel number and the parcel's site address (`parcelAddress`, street line only, with `parcelCity`); the reader writes them as the permit's address. A `parcelCity` of `UNINCORPORATED <county>` is not a city and is left out. Test: `node --test _shared/permit-geopermits/test/vendor.test.mjs`.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler.
