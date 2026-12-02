# Vendor index

Working code by source platform. Before writing a fetcher or transform for a new county,
find the platform here and start from the listed files. Add or update a line when a county
pull request merges.

| Platform | Recognize it by | County | Start from | Notes |
|---|---|---|---|---|
| ArcGIS layer behind a city map proxy | A map page that posts to `<page>.ashx?<service>/query` | `duval/` | `capture/harvest_bid.py`, `transform/convert_permits.py` | Send the map page as `Referer`. Keyset pagination on `OBJECTID` against a frozen maximum |
| ArcGIS layer, point geometry for linking | Same layer, `returnGeometry=true` | `duval/` | `capture/fetch_points.py`, `transform/link_v2.py` | Link a record to a parcel only when its point lies in exactly one parcel. Validate on records with a known parcel first |
| Property appraiser bulk files (Florida) | A "data offerings" download page with sales and certified roll files | `duval/` | `transform/rebuild_county.py` | Rebuilds a published group with full sales and tax while keeping property CIDs |
| Filebase upload of a large archive | Archives over about 3 GB | `duval/` | `pipeline/upload_group.sh` | A server-side copy drops the `import=car` metadata, so the local archive goes straight to the `import/` key |
| Accela Citizen Access | `aca-prod.accela.com/<TENANT>` record search | `hillsborough/` | `capture/accela_export.py`, `capture/accela-pages-job/fetch_accela_pages.py`, `transform/issuer_permits.py` | Use the portal's "Download results" CSV per month for the full list; fetch record pages (about 4.5 s each) only for permits whose address matches no single parcel. Blocks VPN addresses |
| Retired county permit report site | `app.hillsboroughcounty.org/DevelopmentServices/PermitReports` with a search form that errors | `hillsborough/` | `capture/county_legacy_streets.py`, `capture/county_legacy_pages.py`, `transform/county_legacy_permits.py` | List permits per street, then one page per permit. Slow down after errors and at night; the site has site-wide outages |
| MaintStar public portal | `<host>.maintstar.co/<city>portal` record search returning JSON | `hillsborough/` | `capture/plantcity_maintstar.py` | Anonymous JSON search |
| Filebase upload of a complete tables CAR | `dag/import` answers "the CAR is missing blocks" | `hillsborough/` | `pipeline/tables_full_car.py`, `pipeline/dag_import.py`, `pipeline/publish_permits.py` | Since about 2026-11-30: send the tables root, every part and the archive's blocks in one CAR |
