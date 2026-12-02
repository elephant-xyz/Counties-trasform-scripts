# Hillsborough permits, publish 2b: Accela record pages

Instructions for Claude (or a person) on a second machine. **To start with Claude: paste `PROMPT.md` as the
first message**; it has the full background and rules. The job only **downloads public permit pages** and saves
them. It reads nothing else on this machine and writes only inside this folder.

## What it does

`records.tsv` lists 90,479 permits from the City of Tampa and Hillsborough County Accela portals
(aca-prod.accela.com/TAMPA and /HCFL) whose address did not match a single parcel. The record page shows the
parcel the city or county recorded, so each page lets the main machine link the permit correctly.
`fetch_accela_pages.py` opens each record by number and saves its page to `out/<AGENCY>/<number>.html.gz`.

## Rules (important)

- **No VPN.** The portal blocks VPN addresses.
- **One process per network.** Two machines on the same home or office internet connection count as one; running
  both gets the connection blocked. Use a different network than the main machine once its VPN is off.
- Do not speed it up (no lower pauses, no parallel processes). Blocks last 10+ minutes and grow.
- The script waits out blocks and network drops by itself. Stopping and restarting is safe: saved pages are skipped.
- Keep the machine awake (macOS: run it under `caffeinate -i`).

## Steps

```bash
cd <this folder>
pip3 install requests beautifulsoup4
python3 fetch_accela_pages.py --test
```

The test fetches 3 records and prints them; each line should say `saved` with record text. If it says `blocked`,
the network is blocked (check no VPN, wait 15 minutes, try again).

Then start the full run (about 4.5 s per record, so roughly 4–5 days for the whole list on one machine; use
`--part 1/2` if the main machine takes part 2/2):

```bash
caffeinate -i nohup python3 fetch_accela_pages.py > run.out 2>&1 &
```

Progress: `tail fetch.log` (a line every 250 records). Count saved: `find out -name '*.html.gz' | wc -l`.

## Sending results back

Zip `out/`, `fetch.log` and `not_found.tsv` (if present) and copy the zip to the main machine. Partial results are
fine; they can be sent at any time and again later.
