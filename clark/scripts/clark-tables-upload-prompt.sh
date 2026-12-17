#!/usr/bin/env zsh
# Ask for the Filebase keys (hidden), then run the Clark tables S3 upload in this same shell.
read -s "FILEBASE_ACCESS_KEY?Filebase access key: "; echo
read -s "FILEBASE_SECRET_KEY?Filebase secret key: "; echo
export FILEBASE_ACCESS_KEY FILEBASE_SECRET_KEY FILEBASE_BUCKET=elephant-oracle-county-repair
bash ~/oracle-runtime/scripts/clark-tables-s3-upload.sh
