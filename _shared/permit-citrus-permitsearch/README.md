# permit-citrus-permitsearch

Reader for the Citrus County FL Permit Search Portal (county-scripts `citrus-fl/permit/citrus-fl-county-permitsearch.js`): `input.html` is `detail.xhtml?apno=<permit>`. Read: Permit Number, Type, Added On, Status (...), Issued On, Final On, Description of Work, Primary Address, Parcel (the appraiser's parcel number) and the Primary Licensed Contact (contractor). Configs set `idParam: "apno"`.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler. HTML is read with a small tag-stripping reader (`pageLines`, `byId`) in this file: the generated handler is imported without node_modules.
