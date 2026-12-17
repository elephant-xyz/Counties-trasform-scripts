# permit-etrakit

Reader for CentralSquare eTRAKiT public permit searches (county-scripts lane P3d eTRAKiT scripts, e.g. `jefferson-co/permit/jefferson-co-arvada-etrakit.js`, `snohomish-wa/permit/snohomish-wa-marysville-etrakit.js`): `input.html` is the answer page of the Permit Number EQUALS search (POST `<root>/Search/permit.aspx`). The grid columns differ by portal and are read by header text (permit number, applied, issued, finaled, CO issued, type, sub type, status, SITE_APN, address, description, notes, contractor). Configs set `idParam: "ctl00$cplMain$txtSearchString"` (the searched permit number in the seed's form body) and `city` (the grid prints no city).

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler.
