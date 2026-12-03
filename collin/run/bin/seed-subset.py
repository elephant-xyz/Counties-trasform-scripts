"""Write to stdout a tar.gz holding out/<pid>/<seed file> for every city-linked property
that is not in the CAD permit group, taken from the county chunk archives (for build-pi-v4 on another machine)."""
import glob, io, json, os, sys, tarfile
ROOT = sys.argv[1]
SEED = "bafkreibhurphpjdq33ysit57jtzmdldgngepsdbsw4vm7esawth2ezgaxu"
BASE = {"address.json", "parcel.json", "property.json", "relationship_address_has_parcel.json", f"{SEED}.json"}
need = set()
for l in open(os.path.join(ROOT, "run/data/permits-portals/linked.jsonl")):
    need.add(json.loads(l)["pid"])
for f in glob.glob(os.path.join(ROOT, "run/data/permits-bulk/snapshot/*/linked-permits.jsonl")) + \
         glob.glob(os.path.join(ROOT, "run/data/permits-bulk/snapshot-relink/*/linked-permits.jsonl")):
    for l in open(f):
        need.add(json.loads(l)["parcel_identifier"])
cad = set()
for arc in glob.glob(os.path.join(ROOT, "run/archive/permit-chunk-0*.tar.gz")):
    with tarfile.open(arc, "r|gz") as t:
        for m in t:
            p = m.name.lstrip("./").split("/")
            if len(p) == 3 and p[0] == "out":
                cad.add(p[1])
need -= cad
print(json.dumps({"need": len(need)}), file=sys.stderr, flush=True)
out = tarfile.open(fileobj=sys.stdout.buffer, mode="w|gz")
n = 0
for arc in sorted(glob.glob(os.path.join(ROOT, "run/archive/chunk-0*.tar.gz"))):
    with tarfile.open(arc, "r|gz") as t:
        for m in t:
            if not m.isfile():
                continue
            p = m.name.lstrip("./").split("/")
            if len(p) == 3 and p[0] == "out" and p[1] in need and p[2] in BASE:
                data = t.extractfile(m).read()
                ti = tarfile.TarInfo(f"out/{p[1]}/{p[2]}"); ti.size = len(data); ti.mtime = 0
                out.addfile(ti, io.BytesIO(data)); n += 1
out.close()
print(json.dumps({"files": n}), file=sys.stderr)
