# alameda-ca permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## alameda-ca-county-permit-portal

- Source: Alameda County Permit Portal (permit.acgov.org) Building Permits (custom), portal `https://permit.acgov.org/BuildingPermitsResidential.aspx`
- Result: recorded: Recorded: permit.acgov.org/BuildingPermitsResidential.aspx is a per-address lookup only (Telerik RadSearchBox that posts back, then a load-on-demand RadComboBox of matching addresses); there is no permit-number or date listing, so it could only run per parcel from an address seed. A search postback (address '20600 LAKE CHABOT') answered HTTP 500 'Object reference not set to an instance of an object': the Telerik client protocol it expects was not reproduced within a polite number of requests (4: robots 404, page x2, one postback). Not scripted; needs a per-address Telerik flow.
