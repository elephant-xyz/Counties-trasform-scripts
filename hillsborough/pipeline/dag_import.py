"""POST a complete CAR to Filebase's IPFS RPC dag/import (pins its root). Keys come from the file named by FILEBASE_ENV_FILE and are never printed.
Usage: dag_import.py <H> <car>"""
import base64, json, os, sys, requests
H, CAR = sys.argv[1], sys.argv[2]
e = {}
for line in open(os.environ["FILEBASE_ENV_FILE"]):
    if "=" in line and not line.startswith("#"):
        k, v = line.strip().split("=", 1); e[k] = v
tok = base64.b64encode(f"{e['FILEBASE_ACCESS_KEY']}:{e['FILEBASE_SECRET_KEY']}:{e['FILEBASE_BUCKET']}".encode()).decode()
with open(CAR, "rb") as f:
    r = requests.post("https://rpc.filebase.io/api/v0/dag/import", params={"pin-roots": "true"},
                      headers={"Authorization": f"Bearer {tok}"}, files={"file": ("tables.car", f, "application/vnd.ipld.car")}, timeout=3600)
print(r.status_code, r.text[:500])
