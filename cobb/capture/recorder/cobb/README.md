# Cobb County GA Superior Court Clerk (Real Estate): mortgage-record harvest

Source: https://superiorcourtclerk.cobbcounty.gov/landmark (Pioneer Landmark Web 1.5, ASP.NET). Since 2026-11-30 15:40Z `/landmark` renders the Landmark home page itself (HTTP 200, no redirect); the app lives under `/LandmarkWeb/`.

## How it runs

- **Unit:** `recorder-cobb-harvest`, linked from `recorder/cobb/recorder-cobb-harvest.service`.
  - Stop: `systemctl --user stop recorder-cobb-harvest`.
- **Tab:** one Helium tab on `superiorcourtclerk.cobbcounty.gov`, reused across restarts the same way as Wake (`tab.json`).
- **Outage handling:**
  - Over Thanksgiving the app returned an ASP.NET 500 ("Server Error in '/LandmarkWeb' Application") to every client, and the clerk's office reopens 11/30.
  - While the site is down, the harvester loads the entry page **at most once per hour**. The last check time persists in `state.json` `lastEntryAt`, so restarts do not add checks. Each check is recorded in `state.json` `downChecks`.
- **Gate:**
  - A plain disclaimer **Accept** with no CAPTCHA is clicked. This is logged as `accepted_plain_disclaimer`, and the disclaimer text is saved to `discovery/00-disclaimer.txt`.
  - A visible reCAPTCHA, hCaptcha or Turnstile frame instead triggers the human wait (tab to front, `notify-send`, wait without reload), as on Wake.
- **Pacing, backoff, auto-pause, control inbox and summary:** identical to Wake (`wc-lib/`).
- **Endpoints** (`landmark.mjs`, all in-page fetch):
  - `GET /LandmarkWeb/search/index?section=searchCriteriaDocuments` returns the doc-type list and the record-count options. The largest record-count option is taken as the result cap.
  - `POST /LandmarkWeb/Search/DocumentTypeSearch` (doctype ids, beginDate, endDate, recordCount) runs the search.
  - `POST /LandmarkWeb/Search/GetSearchResults` returns DataTables JSON (`recordsTotal`, `data[]`), 500 rows per page.
  - `POST /LandmarkWeb/Document/Index` (`id`, `row`, `time`, `navigationType`) returns the viewer; its `var imageCount = N;` is the page count.
  - `GET /LandmarkWeb/Document/DocumentImageCarouselImage2?documentId=<id>` returns the image section, which sets page 1 to `/LandmarkWeb/Document/GetDocumentImage/?documentId=<id>&index=0&pageNum=1&type=normal&time=…&rotate=0`. Pages 2..N use the same URL with `pageNum` changed (as the viewer's Go To Page does). Stored exactly as served.
  - Every response is shape-checked. An unknown index/search shape parks the harvester (`needs_dev`) with the raw response saved in `discovery/`. An unknown **viewer** shape, a login/purchase wall, or any CAPTCHA in the viewer stops **images only** (`state.json` `h.images.stopped` + desktop notification); the index keeps going. To retry images: stop the unit, delete `h.images.stopped`, start.
- **Phases:** the same engine as Wake (`wc-lib/phases.mjs`): doctypes → cap → oldest → index, newest first.
  - Index: walks back from today, one request per step.
  - Images: **SECURITY DEED only** since 2026-12-02 (see "Image queue" below). One image turn after every 4 index requests.
  - Oldest date: found in chunks of `maxRangeDays`, then bisected.
  - Georgia type rules (`landmark.mjs`): security deed / deed to secure debt, assignment, cancellation / satisfaction, modification, subordination, and foreclosure / deed under power.

## URL patterns (live, 2026-12-02)

| Page | URL |
|---|---|
| Entry / home | `/landmark` (home page with the plain **Disclaimer** modal: Accept / No) and `/LandmarkWeb/home/index`, `/LandmarkWeb/Home/RedirectToHome` |
| Disclaimer | modal on the home page, opened by the page's own `LaunchDisclaimer('searchCriteriaDocuments')`; Accept → `POST /LandmarkWeb/Search/SetDisclaimer` → search page. No CAPTCHA (`ReCaptchaSiteKeyV3Active = ''`). |
| Search | `/LandmarkWeb/search/index?theme=.blue&section=searchCriteriaDocuments&quickSearchSelection=` |
| Results | XHR on the search page: `POST /LandmarkWeb/Search/DocumentTypeSearch`, then `POST /LandmarkWeb/Search/GetSearchResults` (DataTables JSON) |
| Viewer / images | `POST /LandmarkWeb/Document/Index`, `GET /LandmarkWeb/Document/DocumentImageCarouselImage2`, `GET /LandmarkWeb/Document/GetDocumentImage/?…&pageNum=N` |

`classifyLandmark` (site.mjs) treats `/landmark` and `/LandmarkWeb/…` on the clerk host as the app (case-insensitive); other clerk pages (WordPress) are "offsite" and lead back to the entry page.

## What Landmark offers (measured 2026-12-02)

- **Doc types:** 229 in the Document Type list. Selected for mortgages (12): SECURITY DEED (primary, images first); ASSIGNMENT, ASSIGNMENT OF SECURITY DEED, ASSIGNMENT OF SECURITY DEED 3X, ASSIGNMENT SECURITY DEED 1XREF; CANCELLATION, CANCELLATION OF SECURITY DEED, CANCELLATION X1/X2 CROSS REFERENC; DEED - FORECLOSURE; QCD ATTCH TO SECURITY DEED; SUBORDINATION AGREEMENT. Generic RELEASE is not selected. Lien, judgment, UCC, NOC and similar cancellations are excluded.
- **Index fields per row:** Landmark document id, grantor(s), grantee(s), record date, doc type, book type (`DE`), book, page, CFN/instrument number, cross references (e.g. `DE 14204 / 3328`), and a legal description with district, land lot, lot, section, subdivision, **parcel id**, street number/name, city and state.
- **Result cap:** 2,000 rows per search. The site's record-count options are 100/500/1000/2000, and a 365-day search returned exactly 2,000. Windows are sized to about 60% of the cap; a capped window is split.
- **Rows per page:** 500 per `GetSearchResults` page (the harvester asks for 500, and the site serves 500).
- **Oldest indexed date:** 1977-01-03 (17 probes; nothing from 1800-01-01 to 1977-01-02 for these types). Dates before 1753 give HTTP 500 (the SQL datetime minimum), so `minDate` is the ISO date `1800-01-01`.
- **Density:** about 118 rows per day across the 12 types (2026-07…12), of which about 55/day are security deeds.
- **Images:** **free**. No login, purchase or CAPTCHA; the viewer has `idDocumentWasPurchased=true` and printing allowed. Each page is a **PNG**, 1-bit grayscale, about 2566×3693 (300 dpi letter), about 114 KB. The first 4 security deeds had 6–19 pages (13.5 on average), about 1.5 MB per document.
- **Watermark:** the viewer draws "Unofficial Copy" as an HTML overlay (`#documentImageInnerWatermark`). The image bytes have no watermark; this was checked on page 1 of doc 7962647. The clerk's own recording stamp (book/page, filed date, intangible tax) is on the image.

## Image queue and page concurrency (since 2026-12-02)

- **Imaged:** SECURITY DEED only (`landmark.mjs` `isImageType`), newest recording first across every indexed month, with no lower date limit. The 100 GB free-disk floor stops images. Ties go to the higher document id.
- **Indexed only:** the other 11 selected types (assignments, cancellations, DEED - FORECLOSURE, QCD ATTCH TO SECURITY DEED, SUBORDINATION AGREEMENT). Generic RELEASE is not a mortgage type and is not selected at all.
- The 5 security deeds imaged before 2026-12-02 are kept; the queue skips any document that has a `receipt.json`.
- **`image-config.json`** is re-read every image turn, so no restart is needed:
  - `concurrency` = page images of one document fetched side by side. Each group of `concurrency` pages is ONE paced slot carrying parallel in-page `fetch()` calls in the same Cobb tab and session (`Pacer.burst`), with no new tab, IP or session.
  - The viewer POST and the image-section GET stay one slot each, and index requests stay sequential at the normal pace.
  - `indexPerImage` = index requests per image turn (4, unchanged). `docsPerTurn` = documents per turn (1).
  - Edit it atomically (write a tmp file, then `mv`).
- **Measurements:** every image request is logged as `img_req` (stage `viewer` / `carousel` / `page`, `conc`, `p`, `of`, status, ms, bytes), and every turn as `image_batch`.
- **Safety, automatic:**
  - Any 403, 429, 5xx, timeout or network error in a turn at concurrency > 1 makes the harvester rewrite `concurrency` one step lower. It records `lastStepDown`, logs `ramp_stop` and sends a notification.
  - A CAPTCHA, login or purchase wall, or an unknown viewer shape, stops images (`h.images.stopped`) and sets `concurrency` to 1. The index keeps going.
  - A session expiry goes back through the plain disclaimer, as before.
- **Ramp:** `image-ramp.py` runs as the transient user unit `cobb-image-ramp`. It steps concurrency 1 → 2 → 3 → 4, spending at least 30 min and at least 3 documents on each step. It settles one step below the first stop signal:
  - 403, 429 or 5xx, timeouts or network errors above the baseline;
  - images stopped (challenge, login or purchase), or a session loss;
  - page latency p50 above 2× baseline, or p95 above 2.5× baseline;
  - pages/h below 1.05× the previous step.

  The step table goes to `image-ramp.json` and its events to `image-ramp.log`.

## Throughput (first run 2026-12-02 14:43–15:41Z, shared 20 s + 0–5 s pacer, the same defaults as Wake/Clark)

- No 4xx/5xx, back-off, CAPTCHA or session loss after the fix (the only 500, at 14:36Z, was our own 1700-01-01 oldest probe).
- Index only (14:55–15:12Z): about 22,500 rows/h, about 190 calendar days/h.
- Index + images interleaved (1 document per 4 index requests, 15:12–15:41Z): about 9,200 rows/h (about 73 days/h) plus about 8.4 security-deed documents/h. Images take about 80% of the requests (about 15.5 requests per document).
- Budget: about 160 requests/h (about 22.5 s/request).

## Mortgage progress

`harvest-watchdog/mortgage-progress.py` (every 15 min) counts SECURITY_DEED + ASSIGNMENT(_OF)_SECURITY_DEED* rows as `index_records` and security-deed receipts as `documents_downloaded`. The all-types total goes in the note. Status: `in_progress` while probing, `downloading` once images exist, `indexed` at phase done, `blocked` only while search is unreachable.

## Tests

`node --test wc-lib/core.test.mjs wc-lib/phases.test.mjs cobb/landmark.test.mjs` (run from `recorder/`). `cobb/landmark.test.mjs` covers the live URL patterns, the positional row parser, the viewer parsers, the SECURITY DEED-only image filter, the config file, page concurrency (one slot per group) and the step-down on a 429.
