#!/bin/bash
# Permits v13 push to Filebase via a temporary AWS bucket + Lambda (same route as v4-v8). Success = pin/ls, not the reply.
set -uo pipefail
export AWS_PROFILE=${AWS_PROFILE:?set AWS_PROFILE} AWS_REGION=us-east-1 AWS_PAGER="" AWS_MAX_ATTEMPTS=10
cd ${WAKE_WORK_DIR}
TS=$(date -u +%Y%m%d%H%M%S); B=wake-nc-push-$TS; R=wake-nc-push-role-$TS; F=wake-nc-push-$TS
echo "$B $R $F" > upload/awspush-v13/names.txt
ACC=$(aws sts get-caller-identity --query Account --output text)
A_ROOT=baguqeeraduzkt2lq4ficpugtdznwir6mvlkqcf3lpppo6bm5af33udsjduua; T_ROOT=baguqeera2snpfsvvqt37c3az4o4zyuhm4sjzlfessdsq5dycz6g7uix4to2a
A_SHA=$(cut -d' ' -f1 upload/cars/permits-v13.car.sha256); T_SHA=$(cut -d' ' -f1 upload/cars/permits-v13-tables-full.car.sha256)
echo "== create $(date -u +%T)"
aws s3api create-bucket --bucket $B >/dev/null || exit 1
aws iam create-role --role-name $R --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null || exit 1
aws iam attach-role-policy --role-name $R --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws iam put-role-policy --role-name $R --policy-name s3read --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"s3:GetObject\",\"Resource\":\"arn:aws:s3:::$B/*\"}]}"
aws configure set s3.multipart_chunksize 16MB; aws configure set s3.max_concurrent_requests 2
echo "== s3 copy $(date -u +%T)"
aws s3 cp upload/cars/permits-v13.car.zst s3://$B/permits-v13.car.zst --only-show-errors || exit 1
aws s3 cp upload/cars/permits-v13-tables-full.car.zst s3://$B/permits-v13-tables-full.car.zst --only-show-errors || exit 1
sleep 10
echo "== lambda $(date -u +%T)"
aws lambda create-function --function-name $F --runtime python3.14 --handler lambda_function.handler --zip-file fileb://upload/awspush-v13/fn.zip \
  --role arn:aws:iam::$ACC:role/$R --timeout 900 --memory-size 10240 --ephemeral-storage Size=10240 --environment "Variables={BUCKET=$B}" >/dev/null || { sleep 15; aws lambda create-function --function-name $F --runtime python3.14 --handler lambda_function.handler --zip-file fileb://upload/awspush-v13/fn.zip --role arn:aws:iam::$ACC:role/$R --timeout 900 --memory-size 10240 --ephemeral-storage Size=10240 --environment "Variables={BUCKET=$B}" >/dev/null || exit 1; }
aws lambda put-function-event-invoke-config --function-name $F --maximum-retry-attempts 0 >/dev/null
aws lambda wait function-active-v2 --function-name $F
push() { # key sha root
  local P; P=$(mktemp); chmod 600 "$P"
  ( set -a; . "${FILEBASE_ENV_FILE}"; set +a; python3 -I -c "import json,base64,os,sys;print(json.dumps({'key':sys.argv[1],'sha256':sys.argv[2],'root':sys.argv[3],'token':base64.b64encode(f\"{os.environ['FILEBASE_ACCESS_KEY']}:{os.environ['FILEBASE_SECRET_KEY']}:{os.environ['FILEBASE_BUCKET']}\".encode()).decode()}))" "$1" "$2" "$3" > "$P" )
  aws lambda invoke --function-name $F --invocation-type Event --cli-binary-format raw-in-base64-out --payload fileb://"$P" /dev/null >/dev/null; rm -f "$P"
  for i in $(seq 1 60); do sleep 60; if ./pin-check.sh "$3" | grep -q '^PINNED'; then echo "== $1 PINNED $(date -u +%T)"; return 0; fi; done
  echo "== $1 NOT pinned after 60 min"; return 1
}
push permits-v13.car.zst $A_SHA $A_ROOT || exit 1
push permits-v13-tables-full.car.zst $T_SHA $T_ROOT || exit 1
for r in $A_ROOT $T_ROOT; do curl -s -o /dev/null -m 120 -w "gateway %{http_code} $r\n" "https://ipfs.filebase.io/ipfs/$r?format=car" -r 0-100; done
echo "== cleanup $(date -u +%T)"
aws lambda delete-function --function-name $F; aws logs delete-log-group --log-group-name /aws/lambda/$F 2>/dev/null
aws s3 rb s3://$B --force >/dev/null; aws iam delete-role-policy --role-name $R --policy-name s3read; aws iam detach-role-policy --role-name $R --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole; aws iam delete-role --role-name $R
echo "== done $(date -u +%T)"
