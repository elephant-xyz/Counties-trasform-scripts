# Add a Filebase S3 import route to Elephant CLI 2 upload

_Drafted with Kirlia on 2026-11-26. Not yet in Asana._

## Context

Operators who publish county archives to Atlas upload CARs and tables with Elephant CLI 2 (elephant-xyz/elephant-cli, `v2` branch, `src/upload.rs`).

At build 94db3af, `upload`:
- uses only Kubo RPC;
- has no read timeout;
- pins `tables.car` recursively, through the whole county archive.

Collin County, TX runs failed with connection resets, even though Filebase still pinned the CAR's root:
- after 2 h 07 m for the 5.4 GB CAR;
- after 44 min for the 1.49 GB tables.

The goal is for large uploads to finish and report the real result, through Filebase's S3 import. That is the route Atlas's publish job uses.

## Description

Add an S3 import route to `upload`:
- It is chosen with `--route s3`, or automatically when the `FILEBASE_*` S3 settings are exported.
- CARs go to the Filebase IPFS bucket with the metadata `import=car`.
- The CID is read from the object's `cid` metadata.
- The CLI then polls pin status and gateway readback until a deadline.

Also:
- add timeouts to every call;
- check the pin after a reset;
- cap retries;
- keep the JSON summary shape.

**Agents:** none. Elephant CLI has no build or configure agent in the team kit yet.

## Acceptance Criteria

- **Large CAR:** upload a CAR over 5 GB with `--route s3` as a multipart object with `import=car`. Report the root CID from the object's `cid` metadata.
- **Tables:** upload a tables directory by adding its Parquet parts, then importing `tables.car` through S3 instead of a recursive `dag/import`.
- **Polling:** poll pin status and gateway readback after each S3 import. Fail with a clear message only when the deadline passes without a pin.
- **Timeouts and retries:** set connect and read timeouts on every HTTP call and cap its retries, so no call hangs or retries without end.
- **Reset test:** force a connection reset after Filebase pins the root. The CLI checks pin/ls and the gateway, then succeeds with a "pinned despite reset" warning.
- **Summary:** keep the JSON summary shape (api or route, root, blocks or parts, gateway URL, timestamp), with no credentials in it.
- **Credentials:** read them only from exported variables, never from `.env`. Pick the S3 route automatically only when the `FILEBASE_*` S3 settings are set.
- **Atlas:** a county root uploaded through the S3 route passes Atlas's validate check.

**Out of scope:** Pinata and other providers, and any change to hashing or to the archive or tables layout.

**Dependencies:**
- the Filebase S3 API: PutObject, multipart upload, and `cid` metadata on the IPFS bucket;
- Atlas's validate check.

## Open points

- **Is the S3 import asynchronous?** On 2026-11-26, a `put-object` with `import=car` on the 4.4 KB county `tables.car` gave a read timeout after 60 s. This suggests Filebase holds the PUT open while it imports and pins, which would make it synchronous too. A retry with no read timeout ran from 15:03 to 16:15 UTC (72 min). It ended with "Connection was closed before we received a valid response". Even so, `head-object` then showed the object with `Cid` = the tables root and `Pinning-Status: pinned`. So S3 import is synchronous too, and Filebase drops long PUTs the same way it drops long RPC calls. The S3 route needs the same pin-check-after-reset logic. Its advantage is the object's `Pinning-Status` metadata, which gives a clean status to poll. Confirm with Filebase how S3 import behaves for a CAR whose root links data that is already pinned.
- **Variable names:** decide the exact `FILEBASE_*` names. The Collin run used `FILEBASE_ACCESS_KEY`, `FILEBASE_SECRET_KEY`, `FILEBASE_BUCKET`, `FILEBASE_ENDPOINT` and `FILEBASE_REGION`.
- **Defaults:** set the retry cap and the default polling deadline.
- **Table parts:** decide whether the Parquet parts still go through RPC `add`, or through S3 as well.
