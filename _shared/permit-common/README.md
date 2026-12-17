# permit-common: permits to the Property Improvement data group

Shared code that turns what a county-scripts **permit prepare script** saves (`<county>/permit/<source_key>.js` on the
`scripts/lane-*-permit-*` branches of elephant-xyz/county-scripts) into the lexicon **Property Improvement** group,
one property at a time, with Elephant CLI 2 (Transform v2 handler).

Per vendor only a small reader lives in `_shared/permit-<vendor>/vendor.js` (arcgis, socrata, ckan, carto, energov,
geopermits). Per source only a config lives in `<county>/permit/<source_key>.config.json`.

| File | What it does |
|---|---|
| `common.js` | Whole records (every non-deprecated property, null where allowed), enums, dates, permit classification (type, action, status), the site address line, the group's entities and relationships, the table reader (`fields` roles). |
| `skeletons.json` | Property lists and nullability of `property_improvement` and `company` from the lexicon. |
| `build.mjs` | `node build.mjs <county> [--check]`: writes `<county>/permit/handlers/<source_key>.js`, one self-contained handler per active config (address-repair parser, common.js, the vendor reader and the config inlined). |
| `test-host.mjs` + `fetch1.mjs` | Local test host for a prepare script: the host tools of county-scripts `types.d.ts`, every request under `lockf` per host, >= 1.5 s apart (or the script's crawl delay), robots.txt honoured, logins, browser steps, CAPTCHAs and challenges refused, `disclaimerApproved` false, a request budget per list window. `node test-host.mjs <script.js> <out> [--to YYYY-MM-DD]` saves the 3 newest permits. |
| `pipeline.mjs` | `node pipeline.mjs <county> <source_key> <prep-dir> <work-dir>`: per saved permit, Seed (parcel id + site address, `source_http_request` = the permit's own request) then the handler (`--data-group "Property Improvement" --embed-captures`), merge, `validate`, `hash`, `validate` the CAR. Publishes nothing. |

## Config (`<county>/permit/<source_key>.config.json`)

```json
{ "key": "...", "name": "...", "vendor": "arcgis", "state": "OH", "county": "hamilton", "countyName": "Hamilton",
  "fips": "39061", "endpoint": "<url without query>", "script": "elephant-xyz/county-scripts#98 <path>",
  "fields": { "permit_number": "PERMIT", "parcel": "PIN", "address": "ADDR", "city": "CITY", "zip": "ZIP",
              "status": "STATUS", "applied": "APPLIED", "issued": "ISSUED", "finaled": "FINALED",
              "type": ["TYPE", "SUBTYPE"], "action": ["WORKCLASS"], "description": ["DESC"], "contractor": ["CONTRACTOR"] },
  "parcelLookup": { "layer": "<county parcel layer>/query", "idField": "PARCELID", "situs": "SITEADDR", "zip": "ZIP", "where": "..." } }
```

`fields` is for table-shaped answers (ArcGIS, Socrata, CKAN, CARTO); EnerGov and GeoPermits have one fixed shape.
A config with `"status": "recorded"` documents a source that was not transformed and why (`reason`); no handler is built.

## Rules the code keeps

- A permit is linked to a parcel only by the parcel number the source prints, or (`parcelLookup`) by a street line that
  matches exactly one parcel's site address in the county parcel layer (one read-only query per permit, through the
  test host). Anything else is reported as unlinked, never guessed.
- `improvement_status`: from the status text, else from dates (finaled/completed/closed: Completed; issued: Permitted).
  `application_received_date` = applied, `permit_issue_date` = issued, `final_inspection_date` = finaled,
  `completion_date` only when the source states completion or CO. `contractor_type` is null unless the source says
  owner-builder (DIY). `fee` only when the source prints one; `permit_required` true.
- The raw capture is embedded (`--embed-captures`) and every entity cites the permit's request.

## Lexicon version

Elephant CLI 2 build 230def2 matches the lexicon published before 2026-12-16 ~23:13 AKST (class `address`, Seed
`address_has_parcel`). The lexicon published after that renames `address` to `normalized_address` (Seed
`normalized_address_has_parcel`, `normalized_address_has_source_http_request`), which this build's seed transform
does not emit. The tests therefore pin a schema cache with the earlier manifest (`ELEPHANT_SCHEMA_CACHE_DIR`,
`PERMIT_PIN_SCHEMAS=1` keeps every CLI call offline). `CONFIG.addressClass = "normalized_address"` makes the handler
write the new class once a CLI build emits the new Seed.

## cfg.listSelect (optional)

For a portal with no request that names one permit (only day or range lists), set `"listSelect": true`. Each permit's capture is then the list page its index row came from (the request recorded is that list request, truthfully), and the pipeline names the permit in `captures.json` (`permit`, as for seed-driven sources), so the handler's `theRecord` picks the row whose permit number matches. A permit missing from its list page fails; it never falls back to another row. Without the option nothing changes. Test: `test/list-select.test.mjs`.

## Report files (PDF), Elephant CLI >= 2.4.0 (lane V2, 2026-12-17)

A config with `"vendor": "report", "capture": "pdf"` reads a saved report file (`<permit>/document.pdf`, as the
county-scripts `files` prepare scripts save it) with `_shared/permit-report/vendor.js` (`CONFIG.report`: start line,
dropped header/footer lines, field regexes). The handler OCRs the PDF itself (`readCaptureBytes()` + `ocr()`).
`pipeline.mjs` first runs the handler through the CLI with no Seed (the list pass: it prints one `@@ROW` line per
permit and writes nothing), takes up to `report.take` (3) permits from the newest report, then runs the handler once
per permit on its Seed (captures.json `permit` + `pages`). Linking rules are unchanged (printed parcel in the
county's format, or a unique exact street line in the county layer); a report of counts only yields no row.

Elephant CLI 2.6.0 against the live lexicon (post-#238): `--data-group` must be `Property Improvement` (the label
validate accepts); a `normalized_address` does not cite the request (the CLI rejects both relationship names for it);
`PERMIT_DATA_GROUP` overrides the label. Two errors remain and come from the CLI, not this code: its seed mode still
writes `address` + `address_has_parcel` (the live Seed wants `normalized_address_has_parcel`), and `--embed-captures`
writes a gzip-encoded `source_document` the live schema rejects (`content_encoding` must be `tar.gz` or null).
