"""Polite anonymous fetcher for the Denton gap-source work (stdlib only; run with python3 -I).

- one request at a time per host, at least MIN_GAP seconds apart (host timestamps in a lock dir, flock-serialised);
- saves raw bytes under the caller's raw/ dir, appends a manifest line {url, file, bytes, sha256, fetchedAt, status};
- never sends credentials or cookies from elsewhere; no CAPTCHA handling of any kind.

CLI: python3 -I fetchlib.py <raw_dir> <url> [<filename>]
"""
import fcntl
import hashlib
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36"
MIN_GAP = 1.5
LOCKS = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".hostlocks")


def utc_now():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _wait(host):
    os.makedirs(LOCKS, exist_ok=True)
    p = os.path.join(LOCKS, re.sub(r"[^A-Za-z0-9.]", "_", host))
    fd = os.open(p, os.O_RDWR | os.O_CREAT)
    fcntl.flock(fd, fcntl.LOCK_EX)
    try:
        raw = os.read(fd, 64).decode() or "0"
        last = float(raw or 0)
    except ValueError:
        last = 0.0
    dt = time.time() - last
    if dt < MIN_GAP:
        time.sleep(MIN_GAP - dt)
    return fd


def _release(fd):
    os.lseek(fd, 0, 0)
    os.ftruncate(fd, 0)
    os.write(fd, ("%.3f" % time.time()).encode())
    fcntl.flock(fd, fcntl.LOCK_UN)
    os.close(fd)


def get(url, data=None, headers=None, timeout=90):
    """Returns (status, bytes, final_url, response_headers). Per-host serialised + spaced."""
    host = urllib.parse.urlsplit(url).hostname or "x"
    fd = _wait(host)
    try:
        h = {"User-Agent": UA, "Accept": "*/*"}
        h.update(headers or {})
        req = urllib.request.Request(url, data=data, headers=h)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, r.read(), r.geturl(), dict(r.headers)
        except urllib.error.HTTPError as e:
            return e.code, e.read(), url, dict(e.headers or {})
    finally:
        _release(fd)


def save(raw_dir, url, name=None, data=None, headers=None, extra=None):
    os.makedirs(raw_dir, exist_ok=True)
    st, b, final, hd = get(url, data=data, headers=headers)
    if not name:
        name = re.sub(r"[^A-Za-z0-9._-]+", "_", urllib.parse.urlsplit(url).path.strip("/"))[-120:] or "index"
    p = os.path.join(raw_dir, name)
    with open(p, "wb") as f:
        f.write(b)
    m = {"url": url, "finalUrl": final, "status": st, "file": name, "bytes": len(b),
         "sha256": hashlib.sha256(b).hexdigest(), "fetchedAt": utc_now(),
         "contentType": hd.get("Content-Type")}
    if data is not None:
        m["postBody"] = data.decode("utf-8", "replace") if isinstance(data, bytes) else str(data)
    if extra:
        m.update(extra)
    with open(os.path.join(raw_dir, "manifest.jsonl"), "a") as f:
        f.write(json.dumps(m) + "\n")
    return m, b


if __name__ == "__main__":
    m, _ = save(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
    print(json.dumps(m))
