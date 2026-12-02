# Workflows: none changed for Bexar

No Restate service, workflow or handler of the bundled Oracle runtime was changed for Bexar, so there is
no runtime file to save here.

How this was checked (2026-12-02): the team-kit worktrees used for Bexar were read with `git status` and
`git diff HEAD`. Every one of them shows no change to a tracked file. The only differences are new,
untracked county files.

| Worktree base | Kit version | Tracked runtime files changed | New, untracked files |
|---|---|---|---|
| `c4ab90c4` (BCAD, Clerk, Tax Office, SA permits, city permits worktrees) | 0.199.0 | none | `skills/use-oracle/runtime/counties/bexar/`, `docs/bexar-sources.yaml`, two fixtures |
| `0ef57e9e` (main Bexar worktree) | 0.203.0 | none | the same |
| `d5c27b42`, `8940b52b` (PR #467 real-browser session, PR #465 collection policy) | 0.204.0 | none | none |

Bexar ran on standalone scripts instead of the Restate runtime. Captures used the collectors in
`../capture/`, and conversion, linking and publication used the converter in `../transform/converter/`
and the recipes in `../pipeline/`. This is also why the county-coverage board could not count Bexar as a
"mined" Restate run (it counts only a passing `runs/bexar/<job>/manifest.json`).

The new county modules that sat under `skills/use-oracle/runtime/counties/bexar/` (kit 0.199.0) are saved
in this folder under their source names. None of them replaces a runtime file:

| Runtime path (new, kit 0.199.0) | Saved here |
|---|---|
| `counties/bexar/bcad/scripts/`, `bcad/capture/*.flow.json` | `capture/bcad/` (`capture.py` holds the same requests as the flow files, which are not kept) |
| `counties/bexar/bcad/transforms/` | `scripts/` (as used for the County build) |
| `counties/bexar/tax-office/` | `capture/tax-office/`, `transform/converter/transforms/tax-office/` |
| `counties/bexar/clerk/` | `capture/clerk/`, `transform/converter/vendor/oracle-bexar/clerk/` |
| `counties/bexar/sa-permits/`, `city-permits/`, `common/` | `capture/permits/sa-legacy/`, `capture/permits/smartgov/`, `transform/converter/vendor/oracle-bexar/` |
| `counties/bexar/merge/` | `transform/converter/vendor/merge/` |
| `docs/bexar-sources.yaml` | `docs/bexar-sources.yaml` |
