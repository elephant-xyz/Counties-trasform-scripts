# Sacramento County, CA (FIPS 06067) - County data group

Source: Sacramento County Assessor Parcel Viewer JSON API (anonymous, plain HTTP).
Findings, measurements and lexicon gaps: `docs/sacramento-county-findings.md`.

## Layout

| Path | What |
|---|---|
| `capture/` | Oracle runtime capture plug-in (`src/counties/sacramento/` in the runtime): 3 serialized, paced GETs per APN, readiness by echoed APN, F5 WAF page detection, dead reasons; writes a Transform v2 input ZIP (`parcel.json`, `address.json`, `captures.json`, `captures/*.json`, byte-preserved bodies with sha256) |
| `transform/handler.js` | Transform v2 handler for the County data group |
| `tools/` | offline Transform v2 harness, lexicon pre-check, sample runner, field-inventory diff, GIS seed builder |
| `tests/` | `node --test tests/` (offline, Node 22.18+) |
| `fixtures/` | 6 byte-preserved API responses (no owner data) and a WAF rejection page |

## Run

```bash
# package
zip -j transform-v2.zip transform/handler.js
# transform one capture produced by capture/capture.mjs
elephant-cli transform --transform-version 2 --transform-zip transform-v2.zip \
  --input-zip <apn>-capture.zip --output-zip <apn>-transformed.zip
elephant-cli validate <apn>-transformed.zip --output-csv errors.csv
```

Inputs: a 14-digit APN as text (leading zeros kept). The Seed group is merged by the Oracle
runtime (`TRANSFORM_SEED` on), with this handler's `address` and `parcel` taking precedence.

## Status

- Offline: 9/9 tests; lexicon pre-check 19/19 rolled samples; field-inventory diff has no
  class (a)/(b) gaps.
- Elephant CLI 2.0.0-alpha.0 (build 94db3af) on 20 real samples: 19 valid / 0 invalid /
  0 transform-failed / 1 dead (source has no record); group validate 19/19, hash 19, CAR
  validate 0 errors, export-tables OK (22 tables).
- Oracle runtime pilot: 25/25 parcels ready at 3 s/request, 0 WAF rejections, reconcile gates pass.
- Capture pace defaults to 3000 ms (`SACRAMENTO_MIN_REQUEST_INTERVAL_MS`); faster paces are unproven
  over long runs (see findings).
