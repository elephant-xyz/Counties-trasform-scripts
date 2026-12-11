#!/usr/bin/env python3
"""Cobb recorder image concurrency ramp (2026-12-02), the method of recorder/wake/README.md.

Steps page concurrency 1 -> 2 -> 3 -> 4 in recorder/cobb/image-config.json (re-read by the
harvester every image turn), each step >= MIN_STEP_MIN minutes of image work and >= MIN_DOCS
documents. Per step it measures, from harvest.log: docs/h, pages/h, MB/h, per-page latency
p50/p95 (ms and s/MB), errors (img_req non-200 / timeouts / network errors, 403/429/5xx on any
host request, pace_failure, backoff), session ends, images_stopped and the harvester's own
ramp_stop.

Stop rule (then settle one step below, which the harvester may already have done itself):
  - any 403/429/5xx, timeout or network error above the baseline step's count,
  - a challenge, login or purchase prompt (images_stopped) or a session loss during the step,
  - a real per-page latency degradation: page p50 > 2x baseline p50 or page p95 > 2.5x baseline p95,
  - no throughput gain: pages/h < 1.05 x the previous step (pages, not docs: documents vary 6-23 pages).
Passing step 4 settles at 4. Index requests are not touched (sequential, same pacer).

Runs as a transient user unit (systemd-run --user --unit cobb-image-ramp). State and the
step table go to recorder/cobb/image-ramp.json; events to recorder/cobb/image-ramp.log.
It never touches the browser, only the config file.
"""
import json
import os
import statistics
import subprocess
import sys
import time
from datetime import datetime, timezone

DIR = os.path.dirname(os.path.abspath(__file__))
LOG = os.path.join(DIR, "harvest.log")
CFG = os.path.join(DIR, "image-config.json")
STATE = os.path.join(DIR, "image-ramp.json")
RAMP_LOG = os.path.join(DIR, "image-ramp.log")
STEPS = [1, 2, 3, 4]
MIN_STEP_MIN = float(os.environ.get("RAMP_MIN_STEP_MIN", "30"))
MIN_DOCS = int(os.environ.get("RAMP_MIN_DOCS", "3"))
MAX_STEP_MIN = 90  # a step that cannot reach MIN_DOCS in 90 min is judged on what it has
POLL_S = 60


def now_iso():
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


def say(event, **kw):
    line = json.dumps({"at": now_iso(), "event": event, **kw})
    with open(RAMP_LOG, "a") as f:
        f.write(line + "\n")
    print(line, flush=True)


def notify(msg):
    try:
        subprocess.run(["notify-send", "-a", "cobb-image-ramp", "Cobb image ramp", msg], timeout=10, check=False)
    except Exception:
        pass


def read_json(p, default):
    try:
        with open(p) as f:
            return json.load(f)
    except Exception:
        return default


def write_json(p, v):
    tmp = p + ".tmp"
    with open(tmp, "w") as f:
        json.dump(v, f, indent=1)
        f.write("\n")
    os.replace(tmp, p)


def set_concurrency(n, reason):
    cfg = read_json(CFG, {})
    cfg["concurrency"] = n
    cfg["ramp"] = {"at": now_iso(), "to": n, "reason": reason}
    write_json(CFG, cfg)
    say("set_concurrency", to=n, reason=reason)


def pct(xs, p):
    if not xs:
        return None
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(p * len(xs)))]


def measure(since, until):
    """Metrics of harvest.log events in [since, until] (epoch seconds)."""
    page_ms, page_spmb, docs, pages, nbytes = [], [], 0, 0, 0
    errors = {"img_non200": 0, "img_err": 0, "http_403_429": 0, "http_5xx": 0, "pace_failure": 0, "backoff": 0}
    session_end = 0
    stopped = []
    ramp_stop = []
    concs = set()
    req = 0
    first_img = last_img = None
    with open(LOG) as f:
        for line in f:
            if '"at":"' not in line:
                continue
            try:
                e = json.loads(line)
            except Exception:
                continue
            t = ts(e["at"])
            if t < since or t > until:
                continue
            ev = e.get("event")
            if ev == "img_req":
                concs.add(e.get("conc"))
                req += 1
                if e.get("err"):
                    errors["img_err"] += 1
                elif e.get("s") != 200:
                    errors["img_non200"] += 1
                if e.get("stage") == "page" and e.get("s") == 200 and e.get("bytes"):
                    page_ms.append(e["ms"])
                    page_spmb.append((e["ms"] / 1000) / (e["bytes"] / 1e6))
                first_img = first_img or t
                last_img = t
            elif ev == "image_doc":
                docs += 1
                pages += e.get("pages") or 0
                nbytes += e.get("bytes") or 0
            elif ev == "net":
                s = e.get("s") or 0
                if s in (403, 429):
                    errors["http_403_429"] += 1
                elif s >= 500:
                    errors["http_5xx"] += 1
            elif ev == "pace_failure":
                errors["pace_failure"] += 1
            elif ev == "backoff":
                errors["backoff"] += 1
            elif ev == "session_end":
                session_end += 1
            elif ev == "images_stopped":
                stopped.append(e.get("reason"))
            elif ev == "ramp_stop":
                ramp_stop.append(e)
    hours = max(1e-9, (until - since) / 3600)
    return {
        "from": datetime.fromtimestamp(since, timezone.utc).strftime("%H:%M"),
        "to": datetime.fromtimestamp(until, timezone.utc).strftime("%H:%M"),
        "minutes": round((until - since) / 60, 1),
        "concSeen": sorted(c for c in concs if c is not None),
        "docs": docs,
        "docsPerH": round(docs / hours, 1),
        "pagesPerH": round(pages / hours, 1),
        "mbPerH": round(nbytes / 1e6 / hours, 1),
        "pagesPerDoc": round(pages / docs, 1) if docs else None,
        "pageMsP50": pct(page_ms, 0.5),
        "pageMsP95": pct(page_ms, 0.95),
        "pageSPerMbP50": round(pct(page_spmb, 0.5), 2) if page_spmb else None,
        "pageSPerMbP95": round(pct(page_spmb, 0.95), 2) if page_spmb else None,
        "pageN": len(page_ms),
        "imgReqPerH": round(req / hours, 1),
        "errors": errors,
        "errorsTotal": sum(errors.values()),
        "sessionEnd": session_end,
        "imagesStopped": stopped,
        "rampStop": ramp_stop,
    }


def verdict(step, m, base, prev):
    if m["imagesStopped"]:
        return "stop", f"images stopped (challenge/login/purchase/unknown shape): {m['imagesStopped'][0]}"
    if m["rampStop"]:
        return "stop", f"harvester stepped down itself: {m['rampStop'][0].get('kinds')}"
    if m["sessionEnd"]:
        return "stop", "session lost during the step"
    if base is not None and step > 1:
        if m["errorsTotal"] > base["errorsTotal"]:
            return "stop", f"errors above baseline: {m['errors']} vs {base['errors']}"
        if base["pageMsP50"] and m["pageMsP50"] and m["pageMsP50"] > 2 * base["pageMsP50"]:
            return "stop", f"page p50 {m['pageMsP50']} ms > 2x baseline {base['pageMsP50']} ms"
        if base["pageMsP95"] and m["pageMsP95"] and m["pageMsP95"] > 2.5 * base["pageMsP95"]:
            return "stop", f"page p95 {m['pageMsP95']} ms > 2.5x baseline {base['pageMsP95']} ms"
        if prev is not None and m["pagesPerH"] < 1.05 * prev["pagesPerH"]:
            return "stop", f"no throughput gain: {m['pagesPerH']} pages/h vs {prev['pagesPerH']} at the previous step"
    return "pass", None


def main():
    st = read_json(STATE, None)
    if not st:
        cfg = read_json(CFG, {})
        st = {"startedAt": now_iso(), "rule": __doc__.split("Stop rule")[1].split("Runs as")[0].strip(), "steps": [], "current": {"conc": int(cfg.get("concurrency", 1)), "since": time.time()}, "settled": None}
        write_json(STATE, st)
        say("ramp_start", conc=st["current"]["conc"])
    while not st.get("settled"):
        time.sleep(POLL_S)
        cur = st["current"]
        cfg = read_json(CFG, {})
        live = int(cfg.get("concurrency", 1))
        now = time.time()
        if live != cur["conc"]:
            # someone (the harvester's step-down, or a person) changed it: record and stop the ramp there
            m = measure(cur["since"], now)
            st["steps"].append({"conc": cur["conc"], **m, "verdict": "stop", "why": f"config changed to {live} outside the ramp ({cfg.get('lastStepDown')})"})
            st["settled"] = {"at": now_iso(), "conc": live, "why": "config changed outside the ramp"}
            write_json(STATE, st)
            say("ramp_settled", conc=live, why="config changed outside the ramp")
            notify(f"Cobb image ramp stopped: concurrency changed to {live} outside the ramp")
            break
        m = measure(cur["since"], now)
        mins = (now - cur["since"]) / 60
        hard = m["imagesStopped"] or m["rampStop"] or m["sessionEnd"]
        if not hard and (mins < MIN_STEP_MIN or (m["docs"] < MIN_DOCS and mins < MAX_STEP_MIN)):
            continue
        base = next((s for s in st["steps"] if s["conc"] == 1), None)
        prev = st["steps"][-1] if st["steps"] else None
        v, why = verdict(cur["conc"], m, base, prev)
        st["steps"].append({"conc": cur["conc"], **m, "verdict": v, "why": why})
        say("step_done", conc=cur["conc"], verdict=v, why=why, docsPerH=m["docsPerH"], pageMsP50=m["pageMsP50"], pageMsP95=m["pageMsP95"], errors=m["errorsTotal"])
        if v == "stop":
            settle = max(1, cur["conc"] - 1)
            if int(read_json(CFG, {}).get("concurrency", 1)) != settle:
                set_concurrency(settle, f"ramp stop at {cur['conc']}: {why}")
            st["settled"] = {"at": now_iso(), "conc": settle, "why": f"stop at {cur['conc']}: {why}"}
            notify(f"Cobb image ramp: stop at {cur['conc']} ({why}); settled at {settle}")
        elif cur["conc"] >= STEPS[-1]:
            st["settled"] = {"at": now_iso(), "conc": cur["conc"], "why": "all steps passed"}
            notify(f"Cobb image ramp: all steps passed; settled at {cur['conc']}")
        else:
            nxt = cur["conc"] + 1
            set_concurrency(nxt, f"ramp step after {cur['conc']} passed")
            st["current"] = {"conc": nxt, "since": time.time()}
        write_json(STATE, st)
    say("ramp_done", settled=st["settled"])


if __name__ == "__main__":
    sys.exit(main())
