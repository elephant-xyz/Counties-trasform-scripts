# Workflows: none changed for Maricopa

No Restate service, workflow or handler of the bundled Oracle runtime was changed for Maricopa, so there is
no runtime file to save here.

How this was checked (2026-12-02):

| Checkout | Kit version | Tracked runtime files changed | For Maricopa |
|---|---|---|---|
| Main team-kit checkout (`0ef57e9e`) | 0.203.0 | `src/counties/permit-profile.mjs`, `permit-profiles.mjs`, `src/permits/adapters/accela.mjs`, `index.mjs`, `tyler-civic-access.mjs`, `src/permits/normalization.mjs` | No. Every change is for Alameda County, CA (its permit profile, parcel formats and two new adapters) and belongs to that county's folder |
| Maricopa permits worktree (`b1b57f6a`) | 0.206.0 | none (`git status` clean; the only commit ahead of main is the Gwinnett GA permits change) | No |

Maricopa ran on standalone scripts, first in the retired county-repair-job runner and from 2026-12-01 in a
county folder of the Oracle runtime. Captures used the fetchers in `../capture/`, conversion used the
transforms in `../transform/`, and validation, hashing, export and upload used the scripts in `../pipeline/`
with the Elephant CLI.

The new, untracked county files that sat in the runtime (kit 0.203.0) are saved in this folder under these
names. None of them replaces a runtime file:

| Runtime path (new, kit 0.203.0) | Saved here |
|---|---|
| `counties/maricopa-az/harvest/` | `capture/permits/accela/` |
| `counties/maricopa-az/transforms/` | `transform/` |
| `counties/maricopa-az/scripts/county/` | `capture/county/` (fetchers, profiles), `pipeline/county/` (part runner, merge) |
| `counties/maricopa-az/scripts/permits-v1` ... `permits-v7` | `capture/permits/`, `transform/reports/`, `transform/link/`, `pipeline/permits-v3` ... `permits-v7` |
| `counties/maricopa-az/scripts/publish/`, `scripts/shared/` | `pipeline/publish/`, `pipeline/shared/`, `capture/permits/shared/` |
| `docs/maricopa-az-sources.yaml`, `docs/maricopa-az-permit-sources.yaml` | `docs/maricopa-sources.yaml`, `docs/maricopa-permit-sources.yaml` |
