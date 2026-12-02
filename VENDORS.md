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
| Tyler EnerGov Citizen Self Service | `.../EnerGov_Prod/SelfService` or `*-energovpub.tylerhost.net/apps/selfservice` | `dallas/` | `capture/energov_harvest.py`, `transform/wave_normalize.py` | One adapter for every tenant (10 Dallas County cities). Link by `MainParcelNumber` only when its situs agrees |
| MyGov public portal | `public.mygov.us/<tenant>` address lookup | `dallas/` | `capture/mygov_harvest.py` | Address-seeded from the appraisal roll situs; one adapter for every tenant |
| OpenGov permitting portal | `<city>tx.portal.opengov.com` | `dallas/` | `capture/opengov_capture.py`, `capture/hp_opengov_page.js` | Fails Turnstile in an automated browser; run in the user's Chrome. When search is off, `/locations/<id>` still lists every record |
| iWorQ permit search | `portal.iworq.net/<CITY>/permits/<screen>` with reCAPTCHA | `dallas/` | `capture/iworq_harvest.py`, `capture/iworq_capture.py` | A person clicks Search; the script pages through results. Never store the token |
| MGO Connect | `mgoconnect.org/cp/search` customer-portal grid | `dallas/` | `capture/mgo_harvest.py` | Needs a signed-in session; query in 30-day windows |
| CityView portal | `/CityViewPortal` on a city host | `dallas/` | `capture/cityview_harvest.py` | Street-name seeded; the portal may drop an IP after ~10k requests |
| Granicus SmartGov | `ci-<city>-tx.smartgovcommunity.com` | `dallas/` | `capture/smartgov_harvest.py` | Anonymous parcel route, seeded by appraisal account |
| CivicPlus CivicGov 4.0 | `civicgov4.com/<tenant>/portal/index.php` | `dallas/` | `capture/civicgov_harvest.py` | Anonymous list and detail routes |
| Socrata open data | `/resource/<id>.json` dataset | `dallas/` | `capture/dallas_socrata_full.py` | Page the dataset, keep a receipt per page |
| Kofile publicsearch.us clerk index | `<county>.tx.publicsearch.us` | `dallas/` | `capture/clerk_search.mjs`, `transform/clerk_resolve.py` | Real Chrome through puppeteer; stop on a human check. Deed references in the appraisal legal text give exact lookups |
| Texas appraisal district bulk files | DCAD "Data Products" ZIP exports | `dallas/` | `capture/fetch_dcad.sh`, `transform/build_full.py`, `transform/trw_levy.py` | One download at a time; rebuild keeps published CIDs |
| Filebase S3 CAR import, tables linked to archive | Import refuses "missing blocks its DAG requires" | `dallas/` | `pipeline/vm_upload_wave.sh` | Upload the archive, then tables CAR + archive blocks as one CAR |
