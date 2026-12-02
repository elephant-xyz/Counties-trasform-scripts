#!/bin/bash
# Part 8: re-key the #257 group (converted11 pi-pr7/group, built on schema-cache-6e5202cf) onto the live manifest 820c2a10
# (only change: new Seed schema bafkreigquj…, adds optional property_has_parcel).
# Proof root (old-key hash) must equal the #257 root baguqeeraw7zyl6lfzvsf6ndan3wdyd3rbhwnblujio4w725raraavoyhcxfq.
W=$BEXAR_DATA_DIR/converted12/_work; P=$BEXAR_CONVERT_DIR/publish
mkdir -p $W/publish; rm -rf $W/publish/published-pi257
s=$(date +%s)
cd /tmp && BEXAR_SCHEMA_CACHE=$BEXAR_DATA_DIR/converted/_work/schema-cache-820c2a10 $BEXAR_DATA_DIR/venv/bin/python -I $P/published_from_group.py \
  --rekey-from $BEXAR_DATA_DIR/converted/_work/schema-cache-6e5202cf $BEXAR_DATA_DIR/converted11/publish/pi-pr7/group $W/publish/published-pi257 > $W/rekey8.log 2>&1
echo "exit $? seconds $(( $(date +%s) - s ))" > $W/rekey8.exit
