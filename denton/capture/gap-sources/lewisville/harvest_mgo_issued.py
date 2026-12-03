#!/usr/bin/env python3
"""Lewisville (C12) issued permits from the city's public report webservice (anonymous, no login).
Link published on https://eservices.cityoflewisville.com/BuildingPermitsIssued/ (via the city's building-permit-reports
page): https://query.cityoflewisville.com/v2/?webservice=MGO_All_Issued_Permits&StartDate=YYYYMMDD&EndDate=YYYYMMDD&datasetformat=csv
One request at a time, >=1.5 s apart. Raw monthly CSVs + manifest.jsonl (url, fetch time, sha256, bytes, rows)."""
import calendar, datetime, hashlib, json, os, time, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(HERE, "raw", "mgo-issued")
URL = "https://query.cityoflewisville.com/v2/?webservice=MGO_All_Issued_Permits&StartDate={a}&EndDate={b}&datasetformat=csv"
UA = "Mozilla/5.0 (Macintosh) public-records-research"


def main():
    os.makedirs(RAW, exist_ok=True)
    man = open(os.path.join(RAW, "manifest.jsonl"), "a")
    today = datetime.date.today()
    y, m = 2019, 1
    while (y, m) <= (today.year, today.month):
        a = "%04d%02d01" % (y, m)
        b = "%04d%02d%02d" % (y, m, calendar.monthrange(y, m)[1])
        url = URL.format(a=a, b=b)
        for attempt in range(4):
            try:
                t0 = time.time()
                body = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=300).read()
                break
            except Exception as e:  # noqa: BLE001
                print("retry", a, e); time.sleep(10 * (attempt + 1))
        else:
            raise SystemExit("failed " + url)
        fn = "issued_%s_%s.csv" % (a, b)
        open(os.path.join(RAW, fn), "wb").write(body)
        rec = {"file": fn, "url": url, "fetchedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
               "sha256": hashlib.sha256(body).hexdigest(), "bytes": len(body), "rows": max(body.count(b"\n") - 1, 0),
               "seconds": round(time.time() - t0, 2)}
        man.write(json.dumps(rec) + "\n"); man.flush(); print(rec)
        time.sleep(1.5)
        m += 1
        if m == 13:
            y, m = y + 1, 1


if __name__ == "__main__":
    main()
