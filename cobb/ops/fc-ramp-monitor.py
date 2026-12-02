#!/usr/bin/env python3
"""Cobb full-20261126 flow-control monitor + cap ramp (VQueues, scope qpublic).

Every INTERVAL seconds it appends one JSON line to
runtime/data/runs/cobb/full-20261126/fc-monitor.jsonl with:
  vqueue inbox/running/finished (Parcel/qpublic), limiter usage, rule cap,
  ready/dead totals and new since last sample, new capture receipts with
  outcome != "captured", multi-attempt receipts, challenge receipts/log lines,
  new restate.log panic/overflow lines, cobb-restate NRestarts, paused/backing-off Parcels.

Ramp policy (never above MAX_CAP):
  a sample is clean when receipts > 0, non-captured < 1 %, multi-attempt < 5 %,
  0 challenges, 0 new panic/overflow lines, NRestarts unchanged;
  2 consecutive clean samples at the current level -> next level (6 -> 12 -> 18);
  any unclean sample (with receipts > 0) -> step back one level and HOLD (no more raises).
  A stall (finished unchanged for STALL_SAMPLES samples while inbox > 0) is logged, not acted on.
Exits when inbox + running == 0.
"""
import json
import os
import re
import subprocess
import sys
import time
import urllib.request
from datetime import datetime, timezone

ROOT = os.environ["ORACLE_RUNTIME_DIR"]  # the Oracle runtime folder (its data/ is DATA_DIR)
JOB = os.environ.get("COBB_JOB", "full-20261126")
JOB_DIR = os.path.join(ROOT, "data/artifacts/appraisal/cobb", JOB)
OUT = os.path.join(ROOT, "data/runs/cobb", JOB, "fc-monitor.jsonl")
RESTATE_LOG = os.path.join(ROOT, "data/logs/restate.log")
SERVICES_LOG = os.path.join(ROOT, "data/logs/services.log")
ADMIN = os.environ.get("RESTATE_ADMIN_URL", "http://127.0.0.1:19070")
LEVELS = [6, 12, 18]
MAX_CAP = 18
INTERVAL = int(os.environ.get("FC_INTERVAL", "180"))
STALL_SAMPLES = 4  # ~12 min at 3-min samples

ANSI = re.compile(r"\x1b\[[0-9;]*m")


def http(method, path, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(ADMIN + path, data=data, method=method, headers={
        "content-type": "application/json", "accept": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read() or b"null")


def query(sql):
    return http("POST", "/query", {"query": sql})["rows"]


def set_cap(cap):
    assert cap <= MAX_CAP
    http("PUT", "/limits/rules", [{"pattern": "qpublic", "limits": {"concurrency": cap},
                                   "description": "qPublic capture cap (Cobb full-20261126)"}])


def current_cap():
    rows = query("SELECT concurrency FROM sys_rules WHERE pattern = 'qpublic'")
    return int(rows[0]["concurrency"]) if rows else None


def n_restarts():
    out = subprocess.run(["systemctl", "--user", "show", "cobb-restate", "-p", "NRestarts", "--value"],
                         capture_output=True, text=True).stdout.strip()
    return int(out or -1)


def read_new(path, offset):
    size = os.path.getsize(path)
    if size < offset:
        offset = 0
    with open(path, "rb") as fh:
        fh.seek(offset)
        chunk = fh.read()
    return ANSI.sub("", chunk.decode("utf-8", "replace")), size


def scan_files(since):
    ready = dead = new_ready = new_dead = 0
    receipts = []
    with os.scandir(JOB_DIR) as it:
        for entry in it:
            if not entry.is_dir(follow_symlinks=False):
                continue
            for name in ("ready.json", "dead.json", "capture-receipt.json"):
                p = os.path.join(entry.path, name)
                try:
                    mtime = os.stat(p).st_mtime
                except FileNotFoundError:
                    continue
                if name == "ready.json":
                    ready += 1
                    new_ready += mtime > since
                elif name == "dead.json":
                    dead += 1
                    new_dead += mtime > since
                elif mtime > since:
                    receipts.append(p)
    non_captured = multi = challenge = 0
    outcomes = {}
    for p in receipts:
        try:
            with open(p) as fh:
                r = json.load(fh)
        except (OSError, ValueError):
            continue
        outcome = r.get("outcome")
        outcomes[outcome] = outcomes.get(outcome, 0) + 1
        non_captured += outcome != "captured"
        challenge += outcome == "challenge"
        multi += len(r.get("attempts") or []) > 1
    return dict(ready=ready, dead=dead, new_ready=new_ready, new_dead=new_dead,
                receipts=len(receipts), non_captured=non_captured, multi=multi,
                challenge_receipts=challenge, outcomes=outcomes)


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    since = time.time() - INTERVAL  # first sample covers the last interval
    r_off = os.path.getsize(RESTATE_LOG)
    s_off = os.path.getsize(SERVICES_LOG)
    restarts0 = n_restarts()
    clean_streak = 0
    hold = False
    last_finished = None
    stall = 0
    first = True
    while True:
        if not first:
            time.sleep(INTERVAL)
        first = False
        now = time.time()
        files = scan_files(since)
        since = now
        rlog, r_off = read_new(RESTATE_LOG, r_off)
        slog, s_off = read_new(SERVICES_LOG, s_off)
        panic_lines = [l for l in rlog.splitlines() if re.search(r"panic|overflow", l, re.I)]
        challenge_log = len(re.findall(r"qpublic-challenge", slog))
        vq = query("SELECT num_inbox, num_running, num_finished FROM sys_vqueue_meta "
                   "WHERE service_name = 'Parcel' AND scope = 'qpublic'")
        vq = vq[0] if vq else {"num_inbox": None, "num_running": None, "num_finished": None}
        lim = query("SELECT usage, concurrency_limit, num_waiters FROM sys_user_limits WHERE scope = 'qpublic'")
        lim = lim[0] if lim else {}
        stuck = {r["status"]: r["n"] for r in query(
            "SELECT status, count(*) AS n FROM sys_invocation WHERE target_service_name = 'Parcel' "
            "AND status IN ('paused', 'backing-off') GROUP BY status")}
        restarts = n_restarts()
        cap = current_cap()

        rec = files["receipts"]
        nc_pct = 100.0 * files["non_captured"] / rec if rec else None
        multi_pct = 100.0 * files["multi"] / rec if rec else None
        challenges = files["challenge_receipts"] + challenge_log
        clean = (rec > 0 and nc_pct < 1.0 and multi_pct < 5.0 and challenges == 0
                 and not panic_lines and restarts == restarts0)
        unclean = rec > 0 and not clean or bool(panic_lines) or restarts != restarts0

        finished = vq["num_finished"]
        if last_finished is not None and finished == last_finished and (vq["num_inbox"] or 0) > 0:
            stall += 1
        else:
            stall = 0
        last_finished = finished

        action = None
        if cap is not None:
            if unclean:
                clean_streak = 0
                idx = LEVELS.index(cap) if cap in LEVELS else 0
                if idx > 0:
                    new = LEVELS[idx - 1]
                    set_cap(new)
                    action = f"step-back {cap}->{new}, hold"
                else:
                    action = f"degraded at {cap}, hold"
                hold = True
            elif clean:
                clean_streak += 1
                if not hold and clean_streak >= 2 and cap in LEVELS and cap < MAX_CAP:
                    new = LEVELS[LEVELS.index(cap) + 1]
                    set_cap(new)
                    action = f"raise {cap}->{new}"
                    clean_streak = 0

        sample = {
            "t": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "cap": cap, "inbox": vq["num_inbox"], "running": vq["num_running"],
            "finished": finished, "limiter_usage": lim.get("usage"), "waiters": lim.get("num_waiters"),
            "ready": files["ready"], "dead": files["dead"],
            "new_ready": files["new_ready"], "new_dead": files["new_dead"],
            "receipts": rec, "non_captured": files["non_captured"], "multi": files["multi"],
            "non_captured_pct": None if nc_pct is None else round(nc_pct, 2),
            "multi_pct": None if multi_pct is None else round(multi_pct, 2),
            "outcomes": files["outcomes"], "challenges": challenges,
            "panic_overflow_lines": len(panic_lines), "panic_sample": panic_lines[:2],
            "nrestarts": restarts, "parcel_stuck": stuck, "clean": clean,
            "clean_streak": clean_streak, "hold": hold, "stall_samples": stall, "action": action,
        }
        with open(OUT, "a") as fh:
            fh.write(json.dumps(sample) + "\n")
        print(json.dumps(sample), flush=True)
        if vq["num_inbox"] == 0 and vq["num_running"] == 0:
            return


if __name__ == "__main__":
    sys.exit(main())
