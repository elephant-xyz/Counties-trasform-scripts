"""ADDR-ONE-PID v1 roll index (stdlib; python3 -I). Normalization = etrakit_lib.norm_address (etrakit-norm-v1).
Index: cityTaxingUnitCode -> normalized situs address -> set(pID); pID -> situs ZIP5. Roll: DCAD nightly 2026-11-30."""
import csv, json, os, pickle, sys
HERE = os.path.dirname(os.path.abspath(__file__))
PP = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, os.path.join(PP, "etrakit", "harvest"))
import etrakit_lib as L  # noqa: E402
NIGHTLY = os.path.join(PP, "..", "downloads", "dcad", "nightly-20261130", "nightly_appraisals.csv")
CACHE = os.path.join(HERE, "roll-index.pkl")
norm = L.norm_address
RULE = "ADDR-ONE-PID v1"


def load():
    if os.path.exists(CACHE) and os.path.getmtime(CACHE) > os.path.getmtime(NIGHTLY):
        return pickle.load(open(CACHE, "rb"))
    addr, pzip, punit = {}, {}, {}
    with open(NIGHTLY, newline="", encoding="cp1252", errors="replace") as f:
        for r in csv.DictReader(f):
            p = (r.get("pid") or "").strip()
            if not p.isdigit():
                continue
            pid = str(int(p))
            unit = (r.get("cityTaxingUnitCode") or "").strip() or "NONE"
            punit[pid] = unit
            pzip[pid] = (r.get("situsZip") or "").strip()[:5]
            a = r.get("situs_street_address") or " ".join(x for x in (r.get(k, "").strip() for k in (
                "situsStreetNumb", "situsStreetPrefix", "situsStreetName", "situsStreetSuff")) if x)
            k = norm(a)
            if k:
                addr.setdefault(unit, {}).setdefault(k, set()).add(pid)
    d = {"addr": addr, "zip": pzip, "unit": punit}
    pickle.dump(d, open(CACHE, "wb"))
    return d


def resolve(idx, unit, address, printed_zip=None):
    """-> (state, pid|None, candidates). state in linked / no_address / not_in_roll / multiple_pids / zip_differs."""
    k = norm(address) if address else None
    if not k:
        return "no_address", None, [], k
    pids = idx["addr"].get(unit, {}).get(k)
    if not pids:
        return "not_in_roll", None, [], k
    if len(pids) > 1:
        return "multiple_pids", None, sorted(pids), k
    pid = next(iter(pids))
    if printed_zip and idx["zip"].get(pid) and printed_zip[:5] != idx["zip"][pid]:
        return "zip_differs", None, [pid], k
    return "linked", pid, [pid], k


def targets():
    T = {}
    for l in open(os.path.join(PP, "gap-buildings", "targets.jsonl")):
        r = json.loads(l)
        T[r["pid"]] = r
    return T


SUFFIXES = None


def loose_key(k):
    """number + street words with a trailing suffix token dropped (selection of CANDIDATES only, never a link)."""
    global SUFFIXES
    if SUFFIXES is None:
        SUFFIXES = set(L.SUFFIX.values()) | set(L.SUFFIX.keys())
    if not k:
        return None
    t = k.split()
    if len(t) > 2 and t[-1] in SUFFIXES:
        t = t[:-1]
    return " ".join(t) if len(t) >= 2 else None


_LOOSE = {}


def loose_resolve(idx, unit, k):
    if unit not in _LOOSE:
        m = {}
        for kk, ps in idx["addr"].get(unit, {}).items():
            m.setdefault(loose_key(kk), set()).update(ps)
        _LOOSE[unit] = m
    ps = _LOOSE[unit].get(loose_key(k)) if k else None
    return sorted(ps) if ps else []
