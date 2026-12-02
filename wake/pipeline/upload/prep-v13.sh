#!/bin/bash
# v13 upload prep: zstd the archive CAR, build the full tables CAR (Atlas transferTablesViaS3 layout), checksums of the uncompressed CARs.
set -uo pipefail
cd ${WAKE_WORK_DIR}; W=track-b/work/full-v13; C=upload/cars
shasum -a 256 $W/wake-property_improvement.car | cut -d' ' -f1 > $C/permits-v13.car.sha256
zstd -q -T0 -12 -f $W/wake-property_improvement.car -o $C/permits-v13.car.zst && echo ZSTD-OK || exit 1
node build-tables-car.mjs "${WAKE_WORK_DIR}/atlas" $W/tables $C/permits-v13-tables-full.car --full $W/wake-property_improvement.car || exit 1
shasum -a 256 $C/permits-v13-tables-full.car | cut -d' ' -f1 > $C/permits-v13-tables-full.car.sha256
zstd -q -T0 -12 -f $C/permits-v13-tables-full.car -o $C/permits-v13-tables-full.car.zst && rm -f $C/permits-v13-tables-full.car && echo TABLES-OK || exit 1
ls -la $C | grep v13
