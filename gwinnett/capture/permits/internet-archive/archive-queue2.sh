#!/bin/bash
# Second serial web.archive.org queue (runs after archive-queue.sh): Snellville 2011-2016 site captures and
# prefix listings that the mimetype-filtered domain listing can miss.
HERE="$(cd "$(dirname "$0")" && pwd)"; SNV="$HERE/../snellville"
cd "${GWINNETT_REPAIR_DIR:?}/gwinnett-ga-permits-v3"
while pgrep -f 'archive-queue.sh' >/dev/null; do sleep 15; done
node "$SNV/fetch-wayback-list.mjs" "$SNV/snellville-vertical-list.tsv" source/snellville/wayback
"$HERE/cdx-prefix.sh" snv-data www.snellville.org/Data/Sites/1/media/planning-development/documents/
"$HERE/cdx-prefix.sh" snv-d8 www.snellville.org/sites/default/files/uploads/planning-development/documents/
"$HERE/cdx-prefix.sh" snv-vertical www.snellville.org/vertical/sites/
"$HERE/cdx-prefix.sh" snv-old www.snellville.org/documents/plandev/
