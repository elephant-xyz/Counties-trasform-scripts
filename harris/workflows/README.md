# Workflows: none changed for Harris

No Restate service, workflow or handler of the bundled Oracle runtime was changed for Harris, so there is no
runtime file to save here.

How this was checked (2026-12-02): `git status` and `git diff` of the team-kit checkout used for Harris
(`soofi-xyz-team-kit` at `0ef57e9e`, kit version 0.203.0). Six tracked runtime files are modified there
(`src/counties/permit-profile.mjs`, `src/counties/permit-profiles.mjs`, `src/permits/adapters/accela.mjs`,
`src/permits/adapters/index.mjs`, `src/permits/adapters/tyler-civic-access.mjs`, `src/permits/normalization.mjs`).
The diff has no Harris, Houston or Harris-city line: the changes add the Alameda permit profile, the Cloudpermit
and MaintStar adapters and parcel formats for other counties. They belong to those counties' folders.

Harris ran on standalone scripts. The new county files that sat under
`skills/use-oracle/runtime/counties/harris-tx/` (untracked, kit 0.203.0) are saved in this folder under these
names. None of them replaces a runtime file:

| Runtime path (new, kit 0.203.0) | Saved here |
|---|---|
| `counties/harris-tx/harvest/fetch-*.mjs`, `piney-point-harvest.mjs`, `spring-valley-harvest.mjs`, `vertex-probe.mjs`, `replay-published-requests.mjs` | `../capture/permits/` |
| `counties/harris-tx/harvest/` (rows, measure, link rules, v6 builder, checks) | `../transform/permits/` |
| `counties/harris-tx/harvest/run-permits-v6-local.sh`, `compare-car-blocks.mjs` | `../pipeline/permits/` |
| `counties/harris-tx/archive-scripts/v2` to `v5` | `../capture/permits/` (fetchers) and `../transform/permits/v2` to `v5` |
| `counties/harris-tx/transforms/` | `../transform/` (the copies archived from the retired repo, which are the same files) |
| `counties/harris-tx/README.md` | merged into `../README.md` and `../docs/harris-county-findings.md` |
