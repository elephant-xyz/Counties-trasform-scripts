#!/bin/bash
# Write the Filebase keys from Secrets Manager into a mode-0600 env file at $FILEBASE_ENV_FILE.
# Secret values are never printed. Settings: FILEBASE_ENV_FILE, FILEBASE_ACCESS_SECRET_ID,
# FILEBASE_SECRET_SECRET_ID, FILEBASE_BUCKET, optional SECRETS_REGION (default us-east-2).
set -e
umask 077
: "${FILEBASE_ENV_FILE:?}" "${FILEBASE_ACCESS_SECRET_ID:?}" "${FILEBASE_SECRET_SECRET_ID:?}" "${FILEBASE_BUCKET:?}"
mkdir -p "$(dirname "$FILEBASE_ENV_FILE")"
python3 - <<'PY'
import json, subprocess, os
def get(sid):
    s = subprocess.run(["aws","secretsmanager","get-secret-value","--region",os.environ.get("SECRETS_REGION","us-east-2"),"--secret-id",sid,"--query","SecretString","--output","text"],capture_output=True,text=True,check=True).stdout.strip()
    try:
        d = json.loads(s)
        if isinstance(d, dict):
            print(f"{sid}: JSON with keys {sorted(d)}")
            return None if len(d) != 1 else str(next(iter(d.values())))
    except ValueError:
        pass
    print(f"{sid}: plain string, length {len(s)}")
    return s
a = get(os.environ["FILEBASE_ACCESS_SECRET_ID"])
k = get(os.environ["FILEBASE_SECRET_SECRET_ID"])
if a is None or k is None:
    raise SystemExit("secret format not a single value; stopping")
p = os.environ["FILEBASE_ENV_FILE"]
with open(p, "w") as f:
    f.write(f"FILEBASE_ACCESS_KEY={a}\nFILEBASE_SECRET_KEY={k}\nFILEBASE_BUCKET={os.environ['FILEBASE_BUCKET']}\n")
os.chmod(p, 0o600)
print("env file written, mode", oct(os.stat(p).st_mode & 0o777))
PY
