"""Hollywood Park project master reports: fetch with receipts and parse into permit rows.
usage: hollywood_park.py <subcommand> <args>"""
import subprocess, sys


# ---- fetch: was fetch.sh (the same bash script, run unchanged)
_SH_FETCH = r"""#!/usr/bin/env bash
# usage: hollywood_park.py fetch <city> <name> <url>   -> saves raw/<city>/<name>.pdf and appends receipt
set -u
city=$1; name=$2; url=$3
base=${RAW_DIR:-./raw}/$city
mkdir -p "$base"
out="$base/$name.pdf"
if [ -s "$out" ]; then echo "cached $out"; exit 0; fi
ts=$(date -u +%Y-%m-%dT%H:%M:%SZ)
code=$(curl -sL -A 'Mozilla/5.0 (public-records research; permit coverage)' --max-time 180 -o "$out" -w '%{http_code}' "$url")
sha=$(sha256sum "$out" | cut -d' ' -f1)
size=$(stat -c %s "$out")
printf '%s,%s,%s,%s,%s,%s\n' "$name" "$url" "$ts" "$code" "$sha" "$size" >> "$base/receipts.csv"
echo "$code $size $out"
sleep 2
"""


def cmd_fetch():
    """fetch <city> <name> <url>: saves $RAW_DIR/<city>/<name>.pdf (default ./raw) and appends receipts.csv"""
    sys.exit(subprocess.run(["bash", "-c", _SH_FETCH, 'hollywood_park.py fetch', *sys.argv[1:]]).returncode)


# ---- parse: was parse_hp_master.py
def cmd_parse():
    """Parse a Hollywood Park 'PROJECT MASTER REPORT' PDF text into permit rows.
usage: python3 -I hollywood_park.py parse <pdf> <source_url> <out.csv>
Keeps building/improvement permits only; drops pet, pool passes, tree, sign, alarm,
backflow, C of O. No personal names are emitted (ISSUED TO / contractor fields ignored)."""
    import csv, re, subprocess, sys

    pdf, url, out = sys.argv[1:4]
    text = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True).stdout
    pages = text.split("\f")

    DROP = re.compile(r"PET|SWP|SWIM|TREE|SIGN|ALARM|BACKFLOW|CERTIFICATE OF OCC|EMPLOYEE PASS|PUNCH CARD|GARAGE|ESTATE SALE", re.I)
    rows, all_types = [], {}
    cur = None
    for pno, page in enumerate(pages, 1):
        for line in page.splitlines():
            m = re.match(r"\s*PROJECT:\s*(\d+)\s+-\s+(.*?)\s{2,}TYPE:\s*(.*)$", line)
            if m:
                cur = {"num": m.group(1), "desc": m.group(2).strip(), "type": re.sub(r"\s+", " ", m.group(3)).strip(), "page": pno}
                all_types[cur["desc"]] = all_types.get(cur["desc"], 0) + 1
                continue
            if cur is None:
                continue
            m = re.match(r"\s*PROPERTY:\s*(.+?)\s*$", line)
            if m and "addr" not in cur:
                cur["addr"] = re.sub(r"\s+", " ", m.group(1))
                continue
            m = re.search(r"APPLIED DATE:\s*([\d/]+)\s+ISSUED DATE:\s*([\d/]+)", line)
            if m and "issued" not in cur:
                cur["applied"], cur["issued"] = m.group(1), m.group(2)
                if not DROP.search(cur["desc"] + " " + cur["type"]):
                    rows.append(cur)
                continue
            m = re.match(r"\s*SEGMENT:\s*.+?\s+-\s+(.+?)\s*$", line)
            # first work segment; BCAD rows are appraisal-district notifications, not the work
            if m and "issued" in cur and "segment" not in cur and "BEXAR COUNTY APPRAISAL" not in m.group(1):
                cur["segment"] = m.group(1)

    with open(out, "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["city", "address", "permit_number", "type", "date", "source_url", "page"])
        for r in rows:
            mo, d, y = r["issued"].split("/")
            w.writerow(["Hollywood Park", r["addr"], "HP-PKT-" + r["num"], (r["desc"] + " / " + r.get("segment", "")).title().rstrip(" /"), f"{y}-{int(mo):02d}-{int(d):02d}", url, r["page"]])
    print("all projects by description:", sum(all_types.values()), all_types, file=sys.stderr)
    print("kept:", len(rows), file=sys.stderr)


COMMANDS = {
    'fetch': cmd_fetch,
    'parse': cmd_parse,
}
HELP = {
    'fetch': 'fetch <city> <name> <url>: saves $RAW_DIR/<city>/<name>.pdf (default ./raw) and appends receipts.csv',
}


def _call(name, *args):
    """Run subcommand <name> in this process with <args> as its command line."""
    saved = sys.argv
    sys.argv = [f"{saved[0]} {name}", *map(str, args)]
    try:
        COMMANDS[name]()
    finally:
        sys.argv = saved


def main():
    """Run one subcommand with the arguments the separate script took: <this file> <subcommand> <args...>."""
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__.strip() + "\n\nsubcommands:", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        for n, f in COMMANDS.items():
            d = (HELP.get(n) or f.__doc__ or "").strip().splitlines()
            print(f"  {n:22s} {d[0] if d else ''}", file=sys.stderr if len(sys.argv) < 2 else sys.stdout)
        sys.exit(0 if len(sys.argv) > 1 and sys.argv[1] in ("-h", "--help") else 2)
    name = sys.argv.pop(1)
    sys.argv[0] = f"{sys.argv[0]} {name}"
    COMMANDS[name]()


if __name__ == "__main__":
    main()
