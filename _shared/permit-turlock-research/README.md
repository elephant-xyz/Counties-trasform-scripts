# permit-turlock-research

Reader for City of Turlock CA Research Permits (county-scripts `stanislaus-ca/permit/stanislaus-ca-turlock-researchpermits.js`, per APN): `input.html` lists every permit on one Stanislaus County APN (Permit #, Description of Work, Permit Status, Total Valuation; no dates, no site address). The request names a parcel, so the pipeline reads the first permit. No site address means no Seed: these permits are reported unlinked by the shared pipeline.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler. HTML is read with a small tag-stripping reader (`pageLines`, `byId`) in this file: the generated handler is imported without node_modules.
