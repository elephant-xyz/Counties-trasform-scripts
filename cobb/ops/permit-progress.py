#!/usr/bin/env python3
"""permit-progress: per-source Cobb permit progress for the Console's Permits by source tab.

Writes <DATA_DIR>/artifacts/permits/cobb/sources/<source_key>/progress.json for every Cobb permit source in
prismteam-ai/meet-backfill-progress-report data/permit-sources.csv (use-oracle pipeline-reporting.md,
"Local per-source permit progress"). Run by harvest-watchdog.py every 15 min; it can also run on its own.

Read-only toward the harvesters: it only reads their bulk snapshot summaries (rewritten every 20 min),
state files and the watchdog's harvest-status.json. It never touches a unit, the browser or a tab.

Numbers:
  - sources still harvesting or blocked: the harvester's latest bulk snapshot (sourceRecordCount =
    records, linkedParcelCount = properties, dates from its dateCoverage);
  - sources already published (status uploaded): what Atlas holds (ATLAS below), the local snapshot in
    the note. Update ATLAS whenever a Cobb permits PR merges in elephant-xyz/atlas.

A file is rewritten only when its content changes. When any source's status changes (or a file is new)
it starts cobb-permit-progress-push.service (autopush + county-coverage workflow), without waiting.
"""
import json
import os
import subprocess
import sys

from datetime import date, datetime, timezone

# Settings (see cobb/README.md): ORACLE_RUNTIME_DIR (its data/ is the DATA_DIR in ORACLE_DATA_DIRS of
# county-coverage-autopush.sh), HARVEST_STATUS_FILE and HARVEST_WATCHDOG_LOG (written by the harvest watchdog),
# COBB_BROWSER_JOB (default permits-browser-20261127).
DATA = os.path.join(os.environ["ORACLE_RUNTIME_DIR"], "data")
OUT = f"{DATA}/artifacts/permits/cobb/sources"
BULK = f"{DATA}/artifacts/permits/cobb/{os.environ.get('COBB_BROWSER_JOB', 'permits-browser-20261127')}/bulk"
PB = f"{DATA}/permit-browser"
STATUS = os.environ.get("HARVEST_STATUS_FILE", "harvest-status.json")
LOG = os.environ.get("HARVEST_WATCHDOG_LOG", "harvest-watchdog.log")
PUSH_UNIT = "cobb-permit-progress-push.service"

# What Atlas holds per source: elephant-xyz/atlas #186 (county group, qPublic) and #265 (permits group,
# superset of #191/#219/#231/#234, merged 2026-12-02), recounted by source_http_request prefix on 2026-12-02. Dates = earliest of
# issue/application/completion per row, clamped to <= today.
ATLAS_AT = "2026-12-02T13:46:43Z"
ATLAS = {
    "cobb-unincorporated-accela": (29588, 22323, "2022-11-05", "2026-11-26", "#219 #231 #234 #265"),
    "cobb-smyrna-opengov": (8594, 5038, "2022-04-27", "2026-11-27", "#219 #231 #234"),
    "cobb-austell-opengov": (3332, 1345, "2012-01-04", "2026-11-25", "#219"),
    "cobb-smyrna-legacy-arcgis": (1271, 1143, "2015-04-20", "2020-11-24", "#219"),
    "cobb-gis-accela-extract": (6733, 5396, "2025-01-03", "2026-11-19", "#191"),
    "cobb-mableton-cloudpermit": (1733, 905, "2025-06-13", "2026-11-25", "#191"),
    "cobb-powder-springs-excel": (1297, 824, "2018-07-18", "2026-08-27", "#191"),
    "cobb-qpublic-assessor": (181431, 94021, "1950-04-15", "2026-10-30", "#186"),
}
# Earliest plausible date per live source (catalog target_from_date): older values are data-entry noise.
FLOOR = {"cobb-unincorporated-accela": "2005-01-03", "cobb-smyrna-opengov": "2022-04-27",
         "cobb-austell-opengov": "2012-01-04", "cobb-marietta-sagesgov": "2020-01-02"}


def load(path, default=None):
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def clean(s):
    return " ".join(str(s).replace(";", ",").replace("|", "/").split())[:200]


def snap(name):
    """(records, properties, min_date, max_date, completedAt, harvestComplete) of a bulk snapshot."""
    s = load(f"{BULK}/{name}/summary.json", {}) or {}
    today = date.today().isoformat()
    floor = FLOOR.get(name, "1900-01-02")
    lo = [v["min"] for v in (s.get("dateCoverage") or {}).values() if v.get("min")]
    hi = [v["max"] for v in (s.get("dateCoverage") or {}).values() if v.get("max")]
    lo = [d for d in lo if floor <= d <= today]
    hi = [d for d in hi if floor <= d <= today]
    return (s.get("sourceRecordCount") or 0, s.get("linkedParcelCount") or 0, min(lo) if lo else None,
            max(hi) if hi else None, s.get("completedAt"), bool(s.get("harvestComplete")))


def uploaded(key, note, local_at=None):
    rows, props, lo, hi, prs = ATLAS[key]
    return {"status": "uploaded", "records": rows, "properties": props, "min_date": lo, "max_date": hi,
            "note": f"In Atlas via {prs}. {note}".strip(), "updated_at": local_at or ATLAS_AT}


def fmt(n):
    return f"{n:,}"


def build():
    units = (load(STATUS, {}) or {}).get("units", {})
    out = {}

    # Unincorporated Cobb Accela: list walk + detail queue, still harvesting.
    r, p, lo, hi, at, done = snap("cobb-unincorporated")
    st = load(f"{PB}/accela/state.json", {}) or {}
    guard = load(f"{PB}/accela/guard.json", {}) or {}
    a = ATLAS["cobb-unincorporated-accela"]
    au_unit = units.get("accela") or {}
    if guard.get("paused"):
        paused = " Paused after a 429 - needs an operator look."
    elif st.get("paused"):
        paused = " Paused on session errors - needs an operator look."
    else:
        paused = ""
    if au_unit.get("state") == "stopped_ip_hold":
        paused += " IP hold."
    out["cobb-unincorporated-accela"] = {
        "status": "mined" if done else "in_progress", "records": r, "properties": p, "min_date": lo, "max_date": hi,
        "note": f"Local list at {st.get('cursor')} (to 2005-01-03) plus {fmt(st.get('detailsDone') or 0)} CapDetail pages. "
                f"Atlas has {fmt(a[0])} rows on {fmt(a[1])} properties ({a[4]}).{paused}",
        "updated_at": at}

    # Smyrna OpenGov: list done, per-record docs still running.
    r, p, lo, hi, at, done = snap("smyrna")
    sm = load(f"{PB}/smyrna/state.json", {}) or {}
    a = ATLAS["cobb-smyrna-opengov"]
    phase = sm.get("phase")
    out["cobb-smyrna-opengov"] = {
        "status": "mined" if phase == "complete" else "in_progress", "records": r, "properties": p,
        "min_date": lo, "max_date": hi,
        "note": f"Local phase {phase} with docs for {fmt(len(sm.get('docsDone') or {}))} of {fmt(r)} records. "
                f"Atlas has {fmt(a[0])} rows on {fmt(a[1])} properties ({a[4]})",
        "updated_at": at}

    # Austell OpenGov: harvest complete and published; the snapshot keeps refreshing new records.
    r, p, lo, hi, at, done = snap("austell")
    au = load(f"{PB}/austell/state.json", {}) or {}
    if au.get("phase") == "complete":
        out["cobb-austell-opengov"] = uploaded("cobb-austell-opengov",
            f"Harvest complete. Local snapshot {fmt(r)} rows on {fmt(p)} parcels with new records refreshed incrementally", at)
    else:
        out["cobb-austell-opengov"] = {"status": "in_progress", "records": r, "properties": p, "min_date": lo,
                                       "max_date": hi, "note": f"Local phase {au.get('phase')}", "updated_at": at}

    # Marietta SagesGov: reCAPTCHA per search, human tick only.
    r, p, lo, hi, at, done = snap("marietta")
    mu = units.get("marietta") or {}
    waiting = mu.get("state") == "waiting_for_tick"
    if r == 0:
        status, note = "blocked", "reCAPTCHA v2 on every search. Harvester waits in the portal tab for an operator tick. 0 rows so far"
    else:
        status = "mined" if done else "in_progress"
        note = "Waiting for the operator reCAPTCHA tick" if waiting else "Harvesting Issue Date windows newest first"
    out["cobb-marietta-sagesgov"] = {"status": status, "records": r, "properties": p, "min_date": lo, "max_date": hi,
                                     "note": note, "updated_at": at}

    # Published sources whose harvest is finished.
    out["cobb-smyrna-legacy-arcgis"] = uploaded("cobb-smyrna-legacy-arcgis",
        "Retired 2015-2020 ArcGIS layers fetched in full (3,864 raw rows before dedupe)")
    for key, name, what in (("cobb-gis-accela-extract", "county-gis-extract", "County GIS extract"),
                            ("cobb-mableton-cloudpermit", "mableton", "Cloudpermit enumeration"),
                            ("cobb-powder-springs-excel", "powder-springs", "Monthly xlsx reports")):
        s = load(f"{DATA}/artifacts/permits/cobb/permits-dev-20261125/bulk/{name}/summary.json", {}) or {}
        out[key] = uploaded(key, f"{what} harvested {fmt(s.get('sourceRecordCount') or 0)} rows on "
                                 f"{fmt(s.get('linkedParcelCount') or 0)} parcels. Atlas keeps net-new rows after dedupe")
    out["cobb-qpublic-assessor"] = uploaded("cobb-qpublic-assessor",
        "Permits module captured with the qPublic appraisal pass (county group)")

    # Blocked sources with nothing harvested.
    k = load(f"{BULK}/kennesaw/summary.json", {}) or {}
    out["cobb-kennesaw-iworq"] = {"status": "blocked", "records": 0,
        "note": f"Building permits (/600) need a contractor access code. The public /601 search is zoning only "
                f"({fmt(k.get('sourceRecordCount') or 0)} zoning cases harvested not counted)",
        "updated_at": k.get("completedAt") or ATLAS_AT}
    out["cobb-acworth-records"] = {"status": "blocked", "records": 0,
        "note": "Custodian only - no public permit search. Records request to the Building Department not sent",
        "updated_at": ATLAS_AT}

    for key, body in out.items():
        body["note"] = clean(body["note"])
        out[key] = {"source_key": key, "state": "GA", **{k: v for k, v in body.items() if v is not None}}
    return out


def main():
    changed, written = [], []
    for key, body in build().items():
        path = f"{OUT}/{key}/progress.json"
        old = load(path)
        if old == body:
            continue
        os.makedirs(os.path.dirname(path), exist_ok=True)
        tmp = f"{path}.tmp"
        with open(tmp, "w") as f:
            json.dump(body, f, indent=2)
            f.write("\n")
        os.replace(tmp, path)
        written.append(key)
        if not old or old.get("status") != body["status"]:
            changed.append(f"{key}:{(old or {}).get('status')}->{body['status']}")
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    line = f"{now} PERMIT-PROGRESS wrote {len(written)}" + (f" status {', '.join(changed)}" if changed else "")
    if changed and "--no-push" not in sys.argv:
        try:
            subprocess.run(["systemctl", "--user", "start", "--no-block", PUSH_UNIT], timeout=20, check=False)
            line += f" -> started {PUSH_UNIT}"
        except (OSError, subprocess.TimeoutExpired) as e:
            line += f" -> push start failed: {e}"
    if written or changed:
        with open(LOG, "a") as f:
            f.write(line + "\n")
    print(line)
    return 0


if __name__ == "__main__":
    sys.exit(main())
