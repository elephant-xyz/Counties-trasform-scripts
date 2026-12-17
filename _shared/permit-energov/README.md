# permit-energov

Reader for Tyler EnerGov Civic Self-Service (county-scripts `permit/energov.js`): `input.json` is the `api/energov/search/search` answer for Keyword = permit (`Result.EntityResults`). One fixed shape across tenants (CaseNumber, CaseType, CaseWorkclass, CaseStatus, ApplyDate, IssueDate, FinalDate, CompleteDate, ClosedDate, MainParcel, Address), so configs need no `fields`; `fields` may name another column for parcel, contractor, fee or owner-builder.

`VENDOR.rows(text)` returns the records of one capture; `VENDOR.normalize(record, CONFIG)` returns the permit in the shape `_shared/permit-common/common.js` turns into the Property Improvement group. `node _shared/permit-common/build.mjs <county>` inlines this file into each handler.
