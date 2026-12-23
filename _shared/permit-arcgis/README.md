# permit-arcgis

Reader for ArcGIS feature layers (county-scripts `permit/arcgis.js`): `input.json` is `query?where=<idField>='<permit>'&outFields=*&f=json`; one feature per permit (several when a layer repeats the permit, the first is used). The config's `fields` name each role.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler.
