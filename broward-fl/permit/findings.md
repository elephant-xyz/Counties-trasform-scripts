# broward-fl permit findings (2026-12-17)

Test (lane P3a, 2026-12-17): up to 3 newest permits per source, downloaded through the P2 test host (one request at a time per host under the shared host lock, >= 1.5 s apart, robots.txt honoured, no login, CAPTCHA or challenge paths, redirects not followed, `disclaimerApproved` false), then Elephant CLI 2 build 230def2: seed transform, Transform v2 handler with `--data-group "Property Improvement" --embed-captures`, validate, hash, validate CAR. Lexicon pinned as in #843 (manifest published before 2026-12-16 23:13 AKST). Sources that could not be tested are recorded with the exact reason; their config has `"status": "recorded"` and no handler is built.

## broward-davie-esuite

- Source: Town of Davie eSuite (esuite), portal `https://esuite.davie-fl.gov/eSuite.Permits/WelcomePage.aspx`
- Result: recorded: Blocked: esuite.davie-fl.gov answered robots.txt with HTTP 403 and a Cloudflare 'Just a moment...' challenge page (2026-12-17 00:45 AKST). Bot checks are not bypassed; no script written.

## broward-fort-lauderdale-accela

- Source: City of Fort Lauderdale Permits (accela), portal `https://aca-prod.accela.com/FTL/Cap/CapHome.aspx?module=Permits&TabName=Permits`
- Result: recorded: Blocked, not requested: aca-prod.accela.com (Fort Lauderdale agency FTL) answers a Cloudflare managed challenge (seen 2026-12-16; coordinator decision). Bot checks are not bypassed.

## broward-hollywood-accela

- Source: City of Hollywood Accela (accela), portal `https://aca-prod.accela.com/HOLLYWOOD/Cap/CapHome.aspx?module=Building&TabName=Building`
- Result: recorded: Blocked, not requested: aca-prod.accela.com (Hollywood agency) answers a Cloudflare managed challenge (seen 2026-12-16; coordinator decision). Bot checks are not bypassed.

## broward-pembroke-pines-energov

- Source: City of Pembroke Pines EnerGov (energov), portal `https://pembrokepinesfl-energovweb.tylerhost.net/apps/selfservice`
- Result: recorded: Blocked: the EnerGov API (pembrokepinesfl-energovweb.tylerhost.net/apps/selfservice/api/tenants/gettenantslist) answered HTTP 403 {"errorCode":"challenge-required"} (2026-12-17 00:46 AKST): a bot challenge. Not bypassed; no script written.

## broward-plantation-accela

- Source: City of Plantation Accela (accela), portal `https://aca.plantation.org/CitizenAccess/Cap/CapHome.aspx?TabName=Building&module=Building`
- Result: recorded: Blocked: the Accela search page (aca.plantation.org/CitizenAccess/Cap/CapHome.aspx?module=Building) embeds Cloudflare's bot-detection script (/cdn-cgi/challenge-platform/scripts/jsd/main.js); the shared accela code (permit/accela.js refuseHumanCheck) refuses it as a human check and stops after 2 requests (robots.txt, search page). Rule: never bypass a bot check; stricter outcome taken. No script committed.

## broward-unincorporated-posse

- Source: Unincorporated Broward County POSSE (custom), portal `https://dpepp.broward.org/BCS/Default.aspx?PossePresentation=ParcelSearchByAddress`
- Result: recorded: Blocked by the county rule: dpepp.broward.org is Broward County's own site, and Broward County is blocked for this project (queue.csv row 57: 'terms-forbid (refused): county site www.broward.org home 403 Attention Required | Cloudflare'; broward-fl/county.js removed from county-scripts in d3ce606 'Remove lane-4 counties blocked by the 12-16 rules'). The POSSE host also answers robots.txt with a 302 to ErrorPage.aspx (no readable robots). The source is per-parcel (address search) and would need the county parcel seed, which is not used for a blocked county. Not scripted (2 requests: robots, search page).
