# permit-accela

Reader for Accela Citizen Access record detail pages (county-scripts `permit/accela.js`): `input.html` is `Cap/CapDetail.aspx` for one record. Read: record number and type from the header, Record Status, Work Location, Licensed Professional (company), Project Description, Parcel Number. Accela portals behind a bot check or CAPTCHA are not tested (refused by the host).

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. HTML is read with the small tag-stripping reader in this file (the generated handler is imported without node_modules).
