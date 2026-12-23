#!/bin/bash
# Serialises every web.archive.org job (one connection to the host at a time): waits for the running
# Snellville fetch, then the snellville.gov 2025 captures, then the CDX listings of the other city domains.
HERE="$(cd "$(dirname "$0")" && pwd)"; SNV="$HERE/../snellville"
cd "${GWINNETT_REPAIR_DIR:?}/gwinnett-ga-permits-v3"
while pgrep -f 'fetch-wayback-list.mjs .*snellville-list' >/dev/null; do sleep 10; done
node "$SNV/fetch-wayback-list.mjs" "$SNV/snellville-gov-list.tsv" source/snellville/wayback
"$HERE/cdx-domains.sh" cityofsugarhill.com lawrencevillega.org suwanee.com cityofbuford.com norcrossga.net daculaga.gov cityofdacula.com braselton.net braselton.gov cityofgrayson.org loganville-ga.gov berkeleylakega.gov cityofberkeleylake.com cityofmulberry.com mulberryga.gov cityofauburn-ga.org cityoflilburn.com cityofsnellville.org cityofsuwanee.com
