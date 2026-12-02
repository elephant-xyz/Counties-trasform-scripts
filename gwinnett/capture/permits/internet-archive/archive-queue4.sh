#!/bin/bash
# After queue3: CDX listings of the blocked cities' permit portals (Internet Archive copies only; the live
# portals are not contacted), to see whether any permit list or record page was ever archived.
HERE="$(cd "$(dirname "$0")" && pwd)"; SNV="$HERE/../snellville"
cd "${GWINNETT_REPAIR_DIR:?}/gwinnett-ga-permits-v3"
while pgrep -f 'archive-queue3.sh' >/dev/null; do sleep 15; done
"$HERE/cdx-prefix.sh" iworq-duluth duluthpermit.portal.iworq.net/
"$HERE/cdx-prefix.sh" iworq-grayson graysonga.portal.iworq.net/
"$HERE/cdx-prefix.sh" sages-mulberry www.sagesgov.com/mulberry-ga/
"$HERE/cdx-prefix.sh" lville-energov cityoflawrencevillega-energovweb.tylerhost.net/
"$HERE/cdx-prefix.sh" norcross-eps norcrossga.eps.cloud/
"$HERE/cdx-prefix.sh" bsa-2338 'bsaonline.com/?uid=2338'
"$HERE/cdx-prefix.sh" suwanee-permits suwanee.com/services/planning-services-zoning/
echo queue4 done
