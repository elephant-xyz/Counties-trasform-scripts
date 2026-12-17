"""Shady Shores (DCAD C34): Town Council agenda packets on the public CivicClerk API (shadyshorestx.api.civicclerk.com,
2018-11 ->) carry a monthly "Permit Report" table (Permit # | Property | Permit Type | Applied Date).
Anonymous GETs via fetchlib (shared per-host lock). For each packet: save PDF (manifest has sha256), extract text of
pages that contain the report header into text-cache/<fileId>.json, then delete the PDF bytes if no report page
was found (manifest line keeps url/sha256/fetch time). Resumable.
usage: <venv python> -I harvest_packets.py [list|packets]   (needs pypdf)"""
import json, os, re, sys, urllib.parse
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(os.path.dirname(HERE)))
import fetchlib as F  # noqa: E402
RAW = os.path.join(os.path.dirname(HERE), "raw-v2")
LISTS = os.path.join(RAW, "cc-lists")
PK = os.path.join(RAW, "packets")
TC = os.path.join(HERE, "text-cache")
API = "https://shadyshorestx.api.civicclerk.com/v1"
HDR = re.compile(r"Permit\s*#\s+Property\s+Permit Type", re.I)


def list_events():
    ev, url, i = [], API + "/Events?$orderby=startDateTime%20asc", 0
    while url:
        m, b = F.save(LISTS, url, "events_p%03d.json" % i)
        j = json.loads(b)
        for e in j["value"]:
            e["_listFile"], e["_listSha256"] = m["file"], m["sha256"]
            ev.append(e)
        url, i = j.get("@odata.nextLink"), i + 1
    json.dump(ev, open(os.path.join(HERE, "events.json"), "w"))
    return ev


def packets():
    from pypdf import PdfReader
    ev = json.load(open(os.path.join(HERE, "events.json")))
    os.makedirs(TC, exist_ok=True)
    todo = []
    for e in ev:
        if "council" not in (e.get("eventName") or "").lower():
            continue
        for pf in e.get("publishedFiles") or []:
            if pf.get("type") == "Agenda Packet":
                todo.append((e, pf))
    print("packets", len(todo), flush=True)
    for n, (e, pf) in enumerate(todo):
        out = os.path.join(TC, "%s.json" % pf["fileId"])
        if os.path.exists(out):
            continue
        url = API + "/Meetings/GetMeetingFileStream(fileId=%s,plainText=false)" % pf["fileId"]
        name = "pk_%s.pdf" % pf["fileId"]
        m, b = F.save(PK, url, name)
        p = os.path.join(PK, name)
        hits = []
        try:
            r = PdfReader(p)
            for i, pg in enumerate(r.pages):
                try:
                    t = pg.extract_text() or ""
                except Exception:
                    t = ""
                if HDR.search(t):
                    hits.append({"page": i + 1, "text": t})
            npages = len(r.pages)
        except Exception as ex:
            npages, hits = None, []
            m["parseError"] = repr(ex)
        rec = {"fileId": pf["fileId"], "eventId": e["id"], "eventName": e["eventName"], "meetingDate": e["startDateTime"][:10],
               "fileName": pf.get("name"), "url": url, "sha256": m["sha256"], "bytes": m["bytes"], "fetchedAt": m["fetchedAt"],
               "status": m["status"], "pages": npages, "reportPages": hits, "pdfKept": bool(hits)}
        json.dump(rec, open(out, "w"))
        if not hits and os.path.exists(p):
            os.remove(p)
        print(n + 1, len(todo), e["startDateTime"][:10], pf["fileId"], m["bytes"], "hits", len(hits), flush=True)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "all"
    if cmd in ("list", "all"):
        print("events", len(list_events()), flush=True)
    if cmd in ("packets", "all"):
        packets()
