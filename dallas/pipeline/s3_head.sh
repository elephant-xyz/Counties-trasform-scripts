#!/bin/bash
# Print only the Metadata/size of one Filebase object (no credentials echoed).
set -u
set -a; . "${FILEBASE_ENV_FILE:?set FILEBASE_ENV_FILE}"; set +a
export AWS_ACCESS_KEY_ID=$FILEBASE_ACCESS_KEY AWS_SECRET_ACCESS_KEY=$FILEBASE_SECRET_KEY AWS_DEFAULT_REGION=us-east-1
unset AWS_PROFILE AWS_SESSION_TOKEN
aws s3api head-object --bucket "$FILEBASE_BUCKET" --key "$1" --endpoint-url https://s3.filebase.com --query '{size:ContentLength,meta:Metadata,modified:LastModified}' --output json 2>&1 | grep -v -i -e secret -e access
