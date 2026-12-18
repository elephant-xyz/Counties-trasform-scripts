# allegheny-pa permit findings (2026-12-16)

Test: up to 3 newest permits per source, downloaded through the local test host (one request at a time per host, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon: the schema manifest as published before 2026-12-16 23:13 AKST (the build matches it; see the shared PR).

## allegheny-pa-pittsburgh-wprdc-ckan

- Source: City of Pittsburgh PLI Permits (WPRDC) (ckan), endpoint `https://data.wprdc.org/api/3/action/datastore_search_sql`
- Script: `elephant-xyz/county-scripts#107 allegheny-pa/permit/allegheny-pa-pittsburgh-wprdc-ckan.js`
- Prepare: refused_robots, 0/3 permits saved, 1 requests; last list window no list window answered
- Result: recorded, not transformed. Blocked by robots.txt: data.wprdc.org for User-agent * says "Disallow: /api/" (the script reads /api/3/action/datastore_search_sql).
