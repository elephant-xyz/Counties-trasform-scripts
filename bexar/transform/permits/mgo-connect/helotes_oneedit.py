"""Helotes MGO rows the main linker + suffix rule leave unmatched -> the 'street one edit off' rule (part 7, Atlas #241,
Oracle conditions a-g), unchanged. The rule and the conditions were measured and staged for SA legacy + BuildSA in part 7
(those links are in the published group); they are folded in here because Helotes (part 8) is their last use.
Rule: permit number+zip equal a situs number+zip, the normalized street differs from that situs street by exactly one
character edit, exactly one such street and one parcel, and the printed street is not itself in that zip (ELM vs ELK).
Conditions: no directional, digit or suffix edit; letter edits only on names of at least 5 characters.
usage: helotes_oneedit.py <mgo-helotes dir>   (env: BEXAR_DATA_DIR, BEXAR_CONVERT_DIR)"""
import collections, json, os, re, sys
DATA_DIR = os.environ["BEXAR_DATA_DIR"]
CONVERT_DIR = os.environ["BEXAR_CONVERT_DIR"]
D = sys.argv[1]
sys.path.insert(0, f"{CONVERT_DIR}/tracks/sa-permits/lib")
import addr_norm  # noqa: E402

DIRS = set(addr_norm.DIR_ABBR) | {"NORTH", "SOUTH", "EAST", "WEST"}
SUF = set(addr_norm.SUFFIXES.values()) | set(addr_norm.SUFFIXES)

at = collections.defaultdict(lambda: collections.defaultdict(set))  # (num, zip) -> street -> pids
zip_streets = collections.defaultdict(set)
for line in open(f"{DATA_DIR}/atlas/county7/situs.tsv"):
    k, z, pid, _ = line.rstrip("\n").split("\t")
    t = addr_norm.norm(k).split()
    if len(t) < 2 or not t[0][0].isdigit() or not z: continue
    st = " ".join(t[1:]); at[(t[0], z)][st].add(pid); zip_streets[z].add(st)


def lev1(a, b):
    if a == b or abs(len(a) - len(b)) > 1: return False
    if len(a) == len(b): return sum(x != y for x, y in zip(a, b)) == 1
    if len(a) > len(b): a, b = b, a
    i = 0
    while i < len(a) and a[i] == b[i]: i += 1
    return a[i:] == b[i + 1:]


def rule(key, z):
    t = addr_norm.norm(key or "").split()
    if len(t) < 2 or not t[0][0].isdigit() or not z: return None, "no_number_or_zip"
    st = " ".join(t[1:])
    if st in zip_streets[z]: return None, "street_exists_in_zip"
    c = {s: p for s, p in at.get((t[0], z), {}).items() if lev1(st, s)}
    if not c: return None, "no_one_edit_situs"
    if len(c) > 1: return None, "several_one_edit_streets"
    (s, p), = c.items()
    if len(p) != 1: return None, "street_on_several_parcels"
    return next(iter(p)), "one_edit:" + s


def edit(a, b):
    """(position in a, char of a or '', char of b or '') of the single edit turning a into b."""
    if len(a) == len(b):
        i = next(i for i in range(len(a)) if a[i] != b[i]); return i, a[i], b[i]
    if len(a) > len(b):
        i = next((i for i in range(len(b)) if a[i] != b[i]), len(b)); return i, a[i], ""
    i = next((i for i in range(len(a)) if a[i] != b[i]), len(a)); return i, "", b[i]


def classify(printed, situs_st):
    a, b = printed, situs_st
    ta, tb = a.split(), b.split()
    if any(x in DIRS for x in set(ta) ^ set(tb)): return "drop:a_directional"
    i, ca, cb = edit(a, b)
    if (ca + cb).isdigit() or any(c.isdigit() for c in (a[max(0, i - 1):i + 2] + b[max(0, i - 1):i + 2])): return "drop:b_digit"
    if ca in " -" and cb in " -": return "space_hyphen"
    # suffix token: the edit falls in a final token that is a suffix word (either side)
    def last_tok_span(s): return s.rfind(" ") + 1
    if len(ta) > 1 and (i >= last_tok_span(a) and ta[-1] in SUF or i >= last_tok_span(b) and tb[-1] in SUF): return "drop:b_suffix"
    if ta[-1] != tb[-1] and (ta[-1] in SUF or tb[-1] in SUF) and len(ta) == len(tb) and ta[:-1] == tb[:-1]: return "drop:b_suffix"
    name = lambda t: "".join(t[:-1] if len(t) > 1 and t[-1] in SUF else t)
    if min(len(name(ta)), len(name(tb))) < 5: return "drop:c_short_name"
    return "letter"


out, why = [], collections.Counter()
for u in map(json.loads, open(f"{D}/sfx/unlinked_unmatched.jsonl")):
    a = re.split(r"\s+-\s|\(|#", u["address"])[0]
    pid, r = rule(a, (u["zip"] or "")[:5])
    if not pid: why[r] += 1; continue
    printed = " ".join(addr_norm.norm(a).split()[1:]); matched = r.split(":", 1)[1]
    cls = classify(printed, matched); why[cls] += 1
    if not cls.startswith("drop"):
        out.append(dict(u, bcad_prop_id=pid, rule="situs_street_one_edit_unique", one_edit_class=cls, printed_street=printed,
                        matched_street=matched))
os.makedirs(f"{D}/oneedit", exist_ok=True)
with open(f"{D}/oneedit/links.jsonl", "w") as f:
    for x in out: f.write(json.dumps(x) + "\n")
print(dict(why)); [print(x["permit_number"], x["address"], "->", x["bcad_prop_id"], x["matched_street"], x["one_edit_class"]) for x in out]
