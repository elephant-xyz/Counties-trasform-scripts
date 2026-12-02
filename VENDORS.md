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
