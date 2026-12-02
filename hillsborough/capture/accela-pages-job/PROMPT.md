# Prompt for Claude on the second machine

Paste everything below the line as your first message to Claude, opened in this folder.

---

You are helping mine public building-permit data for Hillsborough County, Florida. This folder is a self-contained
job bundle from the main machine. Your only job is to download public permit record pages, keep the download
running until it finishes, and package the results so I can copy them back. Read `README.md` and
`fetch_accela_pages.py` in full before running anything.

## Background (why this exists)

- We publish Hillsborough permits as open data (lexicon `property_improvement` records, one per permit, each linked
  to a property parcel). Permits must come from the issuing authorities: the City of Tampa and Hillsborough
  County, both of which use the Accela Citizen Access portal (https://aca-prod.accela.com/TAMPA and
  https://aca-prod.accela.com/HCFL).
- The main machine already downloaded every permit from those portals through the portal's "Download results"
  CSV export. The CSV gives each permit's address but not its parcel. Permits whose address matched exactly one
  parcel were published (publish 1, live since 2026-11-27).
- The 90,479 permits in `records.tsv` are the ones whose address did **not** resolve to exactly one parcel
  (unit numbers, missing house numbers, several parcels at one address). Each permit's own record page shows the
  parcel the city or county recorded, so fetching these pages lets the main machine link them correctly instead
  of guessing. This is "publish 2b".
- The main machine cannot do it right now: it is on a US VPN for another County site for a few more days, and
  Accela blocks VPN addresses. You are running it in parallel to save about 4 days.

## What to do

1. Check the machine is **not on a VPN** and has Python 3.8+. Install the two libraries:
   `pip3 install requests beautifulsoup4`.
2. Run `python3 fetch_accela_pages.py --test`. Expect 3 lines starting with `saved`, each showing record text.
   - If you see `blocked`, stop it (Ctrl-C), tell me, and try again after 15 minutes. Do not try to get around a
     block.
3. Start the full run in the background so it survives the terminal closing, and keep the machine awake:
   `caffeinate -i nohup python3 fetch_accela_pages.py > run.out 2>&1 &`
   (If I tell you this machine takes half the list, add `1/2` or `2/2` at the end of the python command.)
4. Report status when I ask:
   - saved count: `find out -name '*.html.gz' | wc -l` against 90,479 (or the part's count from the first log line);
   - the last lines of `fetch.log`;
   - how many records are in `not_found.tsv`;
   - whether the process is still running (`pgrep -f fetch_accela_pages.py`).
   Give the ETA from the measured pace (roughly 4–5 s per record, so about 4–5 days for the whole list).
5. If the process has stopped before `fetch.log` says `DONE`, restart it with the same command; it skips pages
   already saved.
6. When I ask for results (partial is fine, any time): zip `out/`, `fetch.log` and `not_found.tsv` into
   `hillsborough-2b-results-<date>.zip` in this folder and tell me its path and size.

## Rules

- Only one copy of the script may run at a time on this network. Never run several in parallel, lower the pauses
  or remove the cool-downs: the portal is behind Cloudflare, blocks last 10+ minutes, and get longer each time.
  The script already waits out blocks by itself.
- Never bypass bot detection, CAPTCHAs or blocks, and never use a VPN or proxy to get around one.
- Do not change the record list or the output layout (`out/<AGENCY>/<number>.html.gz`); the main machine's merge
  step depends on it. If the script has a real bug, explain it to me and wait for my go-ahead before changing it.
- Work only inside this folder. Do not read other files on this machine, and never read or print credentials,
  keys or `.env` files.
- Do not post, upload or send anything anywhere, and do not commit or push anything. I copy the zip myself.
- Answers short and plain, with numbers rather than adjectives.
