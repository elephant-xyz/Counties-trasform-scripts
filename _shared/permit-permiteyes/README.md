# permit-permiteyes

Reader for PermitEyes public view (county-scripts `permit/permiteyes.js`): `input.json` is the town's DataTables answer to a search on the permit number (`{data: [[cell, ...]]}`, cells as HTML). Each town orders its columns its own way, so each source config names them: `columns` (the town's own table headers from its `publicview.php`) and `city` (the town). Read by header: Permit Number, Appl. Date, Issue Date, Site Address (or Street No. + Street Name, Unit No.), Parcel No. / Parcel Id / MapBlockLot, Description, Appl. Type, Appl. Status, Contractor Name.

`VENDOR.rows(text, CONFIG)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler.

`sourceParcel: false` in a config drops the town's own map-block-lot (it is not the county parcel id, e.g. MassGIS `LOC_ID`); the permit is then linked only by `parcelLookup`, a single exact site-address match in the county parcel layer.
