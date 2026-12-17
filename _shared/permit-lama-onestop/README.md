# permit-lama-onestop

Reader for the LAMA "OneStop" public permit page (Berkeley County WV, county-scripts `berkeley-wv/permit/berkeley-wv-county-onestop.js`): `input.html` is `PrmtView.aspx?ref=<reference>`, one permit: header cards (number, type, location), Description, Details, Status Information (Application Submittal / Issuance / Certificate of Completion / Finalize dates when completed), Fees (paid lines summed), Contractors. Location is either a street line or `Parcel: <number>`.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler.
