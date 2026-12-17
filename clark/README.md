# Clark County, NV (FIPS 32003): permit mining scripts

Every script the Oracle agent and the mining session wrote to mine, link, publish and load Clark County permits
(Atlas PRs elephant-xyz/atlas#237 and elephant-xyz/atlas#269). Public sources only: no paid data, no records requests, no CAPTCHA or
bot-check bypass. Credentials are always typed at a hidden prompt and never stored in these files.

| Folder | What it holds |
|---|---|
| `docs/clark-sources.yaml` | Source catalog: every permit issuer, its portal, access status and the reason for any block |
| `src/counties/clark/` | Issuer adapters: Accela CLARKCO (unincorporated), Tyler EnerGov search template, address resolver, Las Vegas / Mesquite / Boulder City / NSCB transforms |
| `services/permit-bulk.ts` | Durable bulk-harvest service (one lane per issuer, checkpoints, backpressure) that the Clark phases run on |
| `scripts/` | Harvest, transform, link, merge, pack, upload and Atlas-entry scripts (`clark-*`), plus `oracle-run-export.py` (Oracle run transcripts) |
| `nscb/` | Nevada State Contractors Board public active-list harvest and license extraction |
| `mesquite/` | Mesquite case-status and Boulder City monthly-report harvesters |
| `tests/` | Unit test for the CLARKCO day-window address paging |
| `report/` | Persist load and status scripts (System flow `atlas-county-persist-load`) |

## Order of a full run

1. **Harvest** each issuer: Las Vegas open-data map layers, Henderson and North Las Vegas EnerGov (`clark-energov-scan.py`,
   `clark-permit-extra-phase.mjs`), Mesquite and Boulder City (`mesquite/`), unincorporated Clark through Accela at 2 requests a
   minute, whole-day searches newest first (`clark-clarkco-*`).
2. **Link** permits to parcels: issuer-printed parcel numbers, else an exact unique match on the County situs index
   (`clark-situs-index.mjs`, `clark-address-link*.py`), then the County address-point layer (`clark-xapo-*.py`).
   Las Vegas map points are street-centerline geocodes and are never used to link.
3. **Transform** to lexicon `Property_Improvement` (`clark-city-permits-transform.mjs`, `clark-lv-transform-v3.mjs`,
   `clark-clarkco-transform.mjs`).
4. **Publish**: `clark-publish-pack-all.sh` (merge every source per parcel, validate, hash, CAR checks, tables, Atlas page),
   `clark-upload-all-prompt.sh` (Filebase keys typed at a prompt), `clark-gateway-prewarm.sh`, `clark-atlas-entry.sh`.
5. **Load** into Persist: `report/clark-persist-load-269.sh` (API key typed at a prompt), `report/clark-persist-status.sh`.

Data and logs are not in this repo: scripts read `DATA_DIR` (default `~/oracle-runtime/data`).
