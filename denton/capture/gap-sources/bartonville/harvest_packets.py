"""Bartonville (DCAD C31): list every meeting on bartonville-tx.municodemeetings.com (/meetings3?page=N) and download the
TOWN COUNCIL (regular/special) agenda packets, which carry the staff "Monthly Permit Report". Also lists the older
CivicPlus AgendaCenter (townofbartonville.com) Town Council packets (?packet=true). Anonymous GETs via fetchlib.
usage: python3 -I harvest_packets.py [--list-only]
"""
import html, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import fetchlib  # noqa: E402
RAW = os.path.join(HERE, "raw")
BASE = "https://bartonville-tx.municodemeetings.com"


def municode_meetings():
    out, page = [], 0
    while True:
        m, b = fetchlib.save(os.path.join(RAW, "lists"), "%s/meetings3?page=%d" % (BASE, page), "meetings3_p%03d.html" % page)
        t = b.decode("utf-8", "replace")
        rows = re.findall(r"<tr[^>]*>(.*?)</tr>", t, re.S)
        n = 0
        for r in rows:
            d = re.search(r'content="([^"]+)"', r)
            ti = re.search(r'data-th="Meeting">\s*(.*?)\s*</td>', r, re.S)
            if not d or not ti:
                continue
            n += 1
            pk = re.search(r'href="(https://[^"]+MEET-Packet-[^"]+\.pdf)"', r)
            out.append({"source": "municode", "date": d.group(1)[:10], "title": html.unescape(ti.group(1)).strip(),
                        "packet": pk.group(1) if pk else None, "listPage": m["file"]})
        if n == 0 or page > 60:
            break
        page += 1
    return out


def agendacenter():
    out = []
    m, b = fetchlib.save(os.path.join(RAW, "lists"), "https://www.townofbartonville.com/AgendaCenter", "agendacenter.html")
    t = b.decode("utf-8", "replace")
    # category id for Town Council and its year list via the CivicPlus UpdateCategoryList endpoint
    cats = re.findall(r'id="cat(\d+)"[^>]*>.*?<h2[^>]*>(.*?)</h2>', t, re.S)
    tc = [c for c, n in cats if "Town Council" in re.sub(r"<[^>]+>", "", n)]
    years = sorted(set(re.findall(r"changeYear\(\s*(\d{4})", t)) | set(str(y) for y in range(2012, 2027)))
    for cat in tc:
        for y in years:
            url = "https://www.townofbartonville.com/AgendaCenter/UpdateCategoryList"
            body = ("year=%s&catID=%s&startDate=&endDate=&term=&prevVersionScreen=false" % (y, cat)).encode()
            m2, b2 = fetchlib.save(os.path.join(RAW, "lists"), url, "ac_cat%s_%s.html" % (cat, y), data=body,
                                   headers={"Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                                            "X-Requested-With": "XMLHttpRequest"})
            t2 = b2.decode("utf-8", "replace")
            for aid in sorted(set(re.findall(r"/AgendaCenter/ViewFile/Agenda/(_\d{8}-\d+)\?packet=true", t2))):
                mm = re.match(r"_(\d\d)(\d\d)(\d{4})-", aid)
                out.append({"source": "agendacenter", "date": "%s-%s-%s" % (mm.group(3), mm.group(1), mm.group(2)),
                            "title": "Town Council (AgendaCenter %s)" % aid,
                            "packet": "https://www.townofbartonville.com/AgendaCenter/ViewFile/Agenda/%s?packet=true" % aid,
                            "listPage": m2["file"]})
    return out


def main():
    ms = municode_meetings() + agendacenter()
    with open(os.path.join(RAW, "meetings.jsonl"), "w") as f:
        for m in ms:
            f.write(json.dumps(m) + "\n")
    want = [m for m in ms if m["packet"] and re.search(r"TOWN COUNCIL|Town Council", m["title"])]
    print(len(ms), "meetings;", len(want), "council packets")
    if "--list-only" in sys.argv:
        return
    have = set()
    mp = os.path.join(RAW, "packets", "manifest.jsonl")
    if os.path.exists(mp):
        have = {json.loads(l)["url"] for l in open(mp)}
    for m in want:
        if m["packet"] in have:
            continue
        name = "%s_%s.pdf" % (m["date"], re.sub(r"[^A-Za-z0-9]+", "-", m["packet"].split("/")[-1])[:60])
        fetchlib.save(os.path.join(RAW, "packets"), m["packet"], name, extra={"meetingDate": m["date"], "meetingTitle": m["title"]})
        print("got", name, flush=True)


if __name__ == "__main__":
    main()
