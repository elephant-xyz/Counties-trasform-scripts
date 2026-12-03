#!/usr/bin/env zsh
# Ask for the Filebase keys (hidden), upload the archive CAR (Kubo RPC) and the self-contained tables CAR
# (S3 import=car), then verify both roots from the gateway by sha256 and write the summaries.
set -e
read -s "FILEBASE_ACCESS_KEY?Filebase access key: "; echo
read -s "FILEBASE_SECRET_KEY?Filebase secret key: "; echo
export FILEBASE_ACCESS_KEY FILEBASE_SECRET_KEY FILEBASE_BUCKET=elephant-oracle-county-repair
P=$HOME/oracle-runtime/data/publish/clark/out/clark-property_improvement
echo "[$(date '+%H:%M %Z')] upload archive CAR ($(du -h $P.car | cut -f1))"
$HOME/oracle-tools/elephant-cli-2/elephant-cli upload $P.car --api https://rpc.filebase.io --output-json $P-upload.json
bash $HOME/oracle-runtime/scripts/clark-tables-s3-upload.sh || python3 -I $HOME/oracle-runtime/scripts/clark-readback.py
