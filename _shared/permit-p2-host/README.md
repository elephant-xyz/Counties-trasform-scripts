# permit-p2-host

The local test host lane P2 used for the county-scripts permit prepare scripts of county-scripts PRs #102-#106, #108
(lane 4) and #104 (lane 3). Same rules as `_shared/permit-common/test-host.mjs` (host lock per host via `lockf`,
>= 1.5 s between requests or the script's crawl delay, robots.txt for `User-agent: *`, one plain UA, browser steps,
logins and challenge answers refused, `disclaimerApproved` false, a request budget), plus what P2's sources needed:

- one anonymous cookie jar per host (eSuite postbacks), redirects handed back to the script unfollowed;
- `--parcels a,b,c` for per-parcel scripts whose `list()` throws (Hernando legacy, Turlock): the rows are built from
  parcel ids given on the command line;
- `--window from:to` (repeatable, smallest first), `--page-size`, `--max-requests`, `--gap`;
- pacing shared with `test-host.mjs` through `<locks>/<host>.last`.

`run-source.sh <county> <key>` runs one source end to end (prepare here, then `_shared/permit-common/pipeline.mjs`).
Each county's `permit/pipeline/run.sh` calls it for that county's tested sources.
