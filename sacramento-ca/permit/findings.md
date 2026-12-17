# sacramento-ca permit findings (2026-12-16)

Test (lane P2): up to 3 newest permits per source (list windows of 1, 7, 30 and 365 days ending 2026-12-09, or the script's own `to`), downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (pinned, see #843).

## sacramento-ca-sacramento-arcgis-issued

- Source: City of Sacramento Building Permits Issued (ArcGIS) (arcgis), endpoint `https://services5.arcgis.com/54falWtcpty3V47Z/ArcGIS/rest/services/BldgPermitIssued_Archive/FeatureServer/0/query/query`
- Script: `elephant-xyz/county-scripts#106 sacramento-ca/permit/sacramento-ca-sacramento-arcgis-issued.js`
- Prepare: blocked, 0/3 saved, 61 requests; last list window no list window answered
- Result: recorded. The script pages the whole BldgPermitIssued_Archive layer by Application (58,000+ rows, 1,000 per request) before it can choose a window; the 60-request test budget was spent on the first window. Not tested further.
