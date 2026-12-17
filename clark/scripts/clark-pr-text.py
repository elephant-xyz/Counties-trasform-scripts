#!/usr/bin/env python3
"""Write PR-BODY.md and PR-COMMAND.md from the latest pack outputs (Clark NV property_improvement)."""
import json, os
PUB = os.path.expanduser("~/oracle-runtime/data/publish/clark"); O = f"{PUB}/out/clark-property_improvement"
SCHEMA = json.load(open(f"{PUB}/out/atlas-page/clark.json"))["groups"]["property_improvement"]["schema"]
h = json.load(open(f"{O}-hash.json")); t = json.load(open(f"{O}-tables-export.json"))
mr = json.load(open(f"{PUB}/input/merge-report.json"))
car, tab = h["car"]["root"], t["root"]; tb = t["tables"]
rows = lambda k: f'{tb.get(k, {}).get("rows", 0):,}'
tables = "; ".join(f"{k} {v['rows']:,}" for k, v in sorted(tb.items()))
body = f"""Publishes the Clark County, NV (FIPS 32003) **Property Improvement** group: **{mr['permits']:,} building permits on {mr['apns']:,} parcels**, every permit linked to its parcel.
Each parcel carries the County-group `property` (copied unchanged from the merged Clark County group, #230, Assessor source)
and `property_has_property_improvement` for every permit, the layout Dallas, Bexar and Cobb use.
No other County-group data is repeated; PR #230 has no permit data.

| | |
|---|---|
| Archive root (`cid`) | `{car}` |
| Tables root (`tables`) | `{tab}` |
| Schema | `{SCHEMA}` (Property_Improvement, live manifest 2026-11-30) |
| Properties / blocks | {h['properties']:,} / {h['car']['blocks']:,} (packed {h['packed']:,}, not packed {h['not_packed']}) |
| Local gates | group validate 0 rows; CAR validate 0 rows; Elephant CLI 2 build `94db3af` |
| Tables | {tables} |

## Coverage by issuer

| Issuer | Source | Notes |
|---|---|---|
| City of Las Vegas | Issuer open-data feeds (ArcGIS current + before-2004 layers), 1919 to Nov 2026 | contractor = NSCB license detail (company + qualifier person) where looked up |
| City of Mesquite | Issuer case-status feed, 1997 to now | no contractors (permit-printed names not used) |
| Boulder City | Issuer monthly permit reports, 2024-2026 | no contractors |
| City of Henderson | Issuer Tyler EnerGov self-service API (tenant headers recorded as sent, lexicon #216) | no contractors |
| City of North Las Vegas | Issuer Tyler EnerGov self-service API (tenant headers recorded as sent, lexicon #216) | no contractors |
| Unincorporated Clark | Accela CLARKCO (Building) | exact address links only |

Permits whose issuer printed no usable parcel number are linked only on an exact, unique situs-address match to a County parcel (basis `candidate:exact-situs-address` kept in the run ledger): {json.dumps({k: v for k, v in mr['appended'].items() if k.startswith('address-link')})}.

Parcels by source: {json.dumps(mr['by_first_source'])}.
{mr['single']:,} parcels are not in the County group's parcel layer (retired/split APNs); each carries one permit via `parcel_has_property_improvement`.

## Schema notes

- `license` / `contractor_has_license` are not in the live lexicon, so NSCB license records are not published (company and person are).
- The live `address` class `county_name` enum lacks "Clark" (lexicon source has it), so the optional `county_name` is omitted.

## Next

- Unincorporated Clark: the county portal is still being mined (one request at a time, newest first); later batches follow.
- NSCB contractor lookups paused at HTTP 403; Boulder City before 2024 is not openly available.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
"""
open(f"{PUB}/PR-BODY.md", "w").write(body)
cmd = f"""# Clark NV (32003) Property Improvement: Atlas PR

```bash
# 1. Upload (FILEBASE_ACCESS_KEY, FILEBASE_SECRET_KEY, FILEBASE_BUCKET exported)
bash ~/oracle-runtime/scripts/clark-publish-upload.sh
# 2. Stage counties/NV/clark.json (no commit)
bash ~/oracle-runtime/scripts/clark-atlas-entry.sh
# 3. Commit, push, open the PR
cd ~/oracle-runtime/data/publish/clark/atlas
git diff --cached --name-only        # only counties/NV/clark.json
git commit -m "Publish NV clark property_improvement" -m "Archive root {car}, tables root {tab}, schema {SCHEMA}. {h['properties']:,} properties, Elephant CLI 2 build 94db3af." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -u origin publish/nv-clark-permits
gh pr create -R elephant-xyz/atlas --base main --head publish/nv-clark-permits \\
  --title "Publish NV clark property_improvement ({mr['permits']:,} permits on {h['properties']:,} parcels)" \\
  --reviewer movsiienko,samandun,mrndacreative --body-file ~/oracle-runtime/data/publish/clark/PR-BODY.md
```

If Som's #230 merges first: `git fetch origin && git reset --hard origin/main`, re-run step 2
(export-tables keeps the `county` group), commit, `git push --force-with-lease`.
"""
open(f"{PUB}/PR-COMMAND.md", "w").write(cmd)
print("PR text written:", car, tab, h["properties"])
