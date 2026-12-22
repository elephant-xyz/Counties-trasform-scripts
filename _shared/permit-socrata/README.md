# permit-socrata

Reader for Socrata SODA (county-scripts `permit/socrata.js`): `input.json` is the `resource/<id>.json?$where=<idField>='<permit>'` row array. The config's `fields` name each role.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler.
