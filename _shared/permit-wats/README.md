# permit-wats

Reader for St. Johns County FL WATSWebX (county-scripts `st-johns-fl/permit/st-johns-fl-county-wats.js`): `input.html` is `APermit<trade>.aspx?PermitNo=<permit>`; values sit in form inputs read by element id (title, Issue Dt, paid fee, Parcel #, job address, type, charge line, first note). Configs set `idParam: "PermitNo"`.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler. HTML is read with a small tag-stripping reader (`pageLines`, `byId`) in this file: the generated handler is imported without node_modules.

`sourceParcel: false` in a config drops the printed parcel number when it is not in the county's own parcel id format (county-scripts `<county>/county.js`); the permit is then linked only by `parcelLookup`, a single exact site-address match in the county parcel layer.
