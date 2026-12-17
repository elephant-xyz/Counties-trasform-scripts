# permit-esuite

Reader for Tyler eSuite Permits (county-scripts `permit/esuite.js`): `input.html` is `ContractorPermitDetails.aspx?id=<n>` for one permit. Read: Permit Type, Permit #, Status ("Permit Completed on <date>" also gives the completion date), Total Charges (fee), Location Address (street line, then "CITY ST, ZIP"), Parcel, Description.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler. HTML is read with a small tag-stripping reader (`pageLines`, `byId`) in this file: the generated handler is imported without node_modules.
