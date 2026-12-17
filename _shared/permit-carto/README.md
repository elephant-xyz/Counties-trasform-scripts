# permit-carto

Reader for CARTO SQL API (county-scripts `permit/carto.js`): `input.json` is `api/v2/sql?q=...` (`rows`). The config's `fields` name each role.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler.
