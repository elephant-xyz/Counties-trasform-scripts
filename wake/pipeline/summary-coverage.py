#!/usr/bin/env python3
"""Writes the 'Coverage summary (read first)' section of SUMMARY.md from work/full-v11/coverage-v11-towns.json."""
import json, re, collections as C
from pathlib import Path
R = Path(__file__).resolve().parent.parent.parent
T = {k: C.Counter(v) for k, v in json.load(open(R / 'track-b/work/full-v11/coverage-v11-towns.json')).items()}
v10 = {r['town']: r for r in json.load(open(R / 'track-b/work/full-v10/coverage-report.json'))['towns']}
V8 = {'RALEIGH': 69.4, 'UNINCORPORATED': 69.9, 'CARY': 56.5, 'APEX': 82.0, 'FUQUAY-VARINA': 69.9, 'WAKE FOREST': 77.0, 'HOLLY SPRINGS': 30.2, 'GARNER': 78.1, 'WENDELL': 79.3, 'KNIGHTDALE': 74.4, 'MORRISVILLE': 5.5, 'ROLESVILLE': 77.8, 'ZEBULON': 79.8, 'ANGIER': 2.3, 'DURHAM': 1.9}
V9 = {'RALEIGH': 69.8, 'UNINCORPORATED': 83.3, 'CARY': 75.4, 'APEX': 82.3, 'FUQUAY-VARINA': 70.5, 'WAKE FOREST': 77.4, 'HOLLY SPRINGS': 38.6, 'GARNER': 78.6, 'WENDELL': 83.5, 'KNIGHTDALE': 79.6, 'MORRISVILLE': 43.3, 'ROLESVILLE': 81.1, 'ZEBULON': 86.1, 'ANGIER': 3.4, 'DURHAM': 2.7}
order = list(V8)
tot = C.Counter()
FIX = sum(n for k, v in json.load(open(R / 'track-b/work/summary-v11/gap-register.json')).items() if not k.startswith('_') for kind, _, n, _ in v if kind == 'fix')
for t in T.values(): tot.update(t)
pct = lambda a, b: f"{100 * a / b:.1f}%" if b else '—'
L = ["## Coverage summary (read first) — permits on Wake County properties, v11 (2026-11-29)", "",
     "**What is counted:** every property in the Wake County group (458,159 tax-roll records: houses, condo/townhouse units, commercial buildings and land). A property is *covered* when at least one permit is linked to it. **Buildings** are the properties expected to have permits. **Land** (vacant land, shared/common areas such as HOA land, other land parcels) normally has no permit but stays in the data because it is part of the county record, and published properties are never removed.", "",
     "### A. Properties by town, and how many should have permits", "",
     "| Town | All properties | Buildings (should have permits) | Land (vacant / common / other) |", "|---|---|---|---|"]
for k in order: L.append(f"| {k.title()} | {T[k]['props']:,} | {T[k]['bld']:,} | {T[k]['land']:,} |")
L.append(f"| **Total** (incl. 5 in Clayton) | **{tot['props']:,}** | **{tot['bld']:,}** | **{tot['land']:,}** |")
L += ["", "### B. How each version added to coverage", "",
      "| Version | Permits | Properties with a permit | % of all properties | Atlas PR |", "|---|---|---|---|---|",
      "| Published before us | 226,751 | 107,665 | 23.5% | — |", "| v3 | 1,064,536 | 220,845 | 48.2% | #180 merged |", "| v4 | 1,094,728 | 236,084 | 51.5% | #195 merged |",
      "| v5 | 1,130,128 | 246,227 | 53.7% | #201 merged |", "| v6 | 1,187,766 | 266,517 | 58.2% | #206 merged |", "| v7 | 1,248,770 | 291,744 | 63.7% | #208 merged |",
      "| v8 | 1,324,663 | 307,076 | 67.0% | #217 merged |", "| v9 | 1,593,839 | 337,787 | 73.7% | #222 merged |", "| v10 | 2,041,753 | 362,033 | 79.0% | #224 merged 11-29 12:03 |",
      f"| **v11** | **2,230,852** | **{tot['with']:,}** | **{pct(tot['with'], tot['props'])}** | #227 merged 11-29 21:41 (latest lexicon, D36) |",
      f"| **v12** | **2,257,040** | **378,040** | **{pct(378040, tot['props'])}** | #229 merged 11-30 06:02 (pinned 04:06; all proofs pass) |", "",
      "**By town (% of all properties with a permit):**", "",
      "| Town | v8 | v9 | v10 | **v11** | v11 buildings with a permit | v11 land with a permit |", "|---|---|---|---|---|---|---|"]
for k in order:
    d = T[k]; L.append(f"| {k.title()} | {V8[k]}% | {V9[k]}% | {v10[k]['coverage_pct']}% | **{pct(d['with'], d['props'])}** | {d['bld_with']:,} / {d['bld']:,} ({pct(d['bld_with'], d['bld'])}) | {d['land_with']:,} / {d['land']:,} |")
L.append(f"| **Total** | 67.0% | 73.7% | 79.0% | **{pct(tot['with'], tot['props'])}** | **{tot['bld_with']:,} / {tot['bld']:,} ({pct(tot['bld_with'], tot['bld'])})** | {tot['land_with']:,} / {tot['land']:,} |")
GR = {k: v for k, v in json.load(open(R / 'track-b/work/summary-v11/gap-register.json')).items() if not k.startswith('_')}
SRC = json.load(open(R / 'track-b/work/summary-v11/town-sources.json'))
KIND = {'fix': 'Approved rule — v12 applies it', 'decision': 'Needs a decision', 'excluded': 'Correctly not linked', 'nosource': 'No reachable data source'}
L += ["", "### C. What remains after v11 — every building without a permit, by category", "",
      "All 44,412 buildings without a permit were classified one by one by a per-town Oracle agent (2026-11-29; reports in `track-e/gap-v11/<town>/oracle-report.md`, samples of 50 per segment confirmed each category). Each town's categories add up exactly to its gap. Four kinds:",
      "- **Approved rule — v12 applies it:** a rule you already approved covers it; v11's builder missed it (no decision needed).",
      "- **Needs a decision:** a held permit would link only under a new or paused rule (P# in `track-e/gap-v9/PENDING-DECISIONS.md`; summary in §D).",
      "- **Correctly not linked:** the only records are not work permits, or belong to another property.",
      "- **No reachable data source:** no permit in any source we can reach under the rules (mostly older homes; records requests are ruled out, D25).", "",
      "| Town | Buildings without a permit | Approved rule (v12) | Needs a decision | Correctly not linked | No reachable source |", "|---|---|---|---|---|---|"]
KT = C.Counter()
for k in order:
    c = C.Counter()
    for kind, _, n, _ in GR[k]: c[kind] += n
    KT.update(c); L.append(f"| {k.title()} | **{sum(c.values()):,}** | {c['fix']:,} | {c['decision']:,} | {c['excluded']:,} | {c['nosource']:,} |")
L.append(f"| **Total** | **{sum(KT.values()):,}** | **{KT['fix']:,}** | **{KT['decision']:,}** | {KT['excluded']:,} | **{KT['nosource']:,}** |")
L += ["", "**Per town, each category with its size and the decision (P#) or rule (D#) that applies:**", ""]
for k in order:
    L += [f"<details><summary><b>{k.title()}</b> — {sum(r[2] for r in GR[k]):,} buildings without a permit</summary>", "", "| Kind | Reason | Buildings | Decision / rule |", "|---|---|---|---|"]
    for kind, why, n, ref in GR[k]: L.append(f"| {KIND[kind]} | {why} | {n:,} | {ref or '—'} |")
    L += ["", "</details>", ""]
DEC = [("P7", "Condo rule (D23, on hold): link complex-wide permits to every unit of the complex", "your call"),
       ("P38", "D34 across PINs: permit names this exact unit but prints another current PIN", "accept only when that PIN is the complex's master parcel"),
       ("P39/P40/P12", "Exact own address beats a neighbour's / parent tract's printed PIN", "your call (main lever for 2000+ homes)"),
       ("P-B", "Looser location / address-variant re-link (paused)", "keep paused or accept with sampling"),
       ("P16/P6/P11", "Septic permits: the lexicon has no septic type", "escalate the lexicon value"),
       ("P34", "Wake Forest Pre-Occupancy inspections as improvements", "not recommended"),
       ("P35", "Holly Springs eSuite applications never issued", "leave out unless applications count"),
       ("P22", "Wake Forest GIS unit-field reading", "your call"),
       ("P15", "Retired-PIN trace through the account number (county)", "accept T1/T2, drop T3"),
       ("D41 (was P25)", "Raleigh portal slices 1000–9999 (unreached pre-2019 legacy numbers) — accepted for v13; portal answered HTTP 403, retrying", "would reach ~500–1,940 of Raleigh's 'no source' buildings"),
       ]
def dsize(code):
    keys = code.split('/'); return sum(n for k in order for kind, _, n, ref in GR[k] if kind == 'decision' and any(ref.startswith(x) or ('= ' + x) in ref or (', ' + x) in ref for x in keys))
L += ["", "### D. Decisions for the reviewer (sizes = buildings in §C that the decision would cover)", "",
      "| Decision | What it would allow | Buildings | Recommendation |", "|---|---|---|---|"]
for code, what, rec in DEC:
    n = dsize(code); L.append(f"| {code} | {what} | {n:,} | {rec} |" if n else f"| {code} | {what} | (overlaps 'no source', see rec.) | {rec} |")
L += ["", "Smaller items (P1–P5, P9, P27, P30, P31, P33, P37, new point-only and split-lot rules) are in §C per town and in `PENDING-DECISIONS.md`. Records requests (D25), Cary Click2Gov (D26), Garner's legacy lookup (D28) and CAPTCHA-protected portals (Angier) stay excluded; together with older homes predating each town's online records they make up the 'no reachable source' column.", ""]
L += ["### E. v12 — approved-rule fixes found by the gap agents (not built yet)", "",
      "| Town | Buildings | What v11 missed |", "|---|---|---|"]
for k in order:
    for kind, why, n, ref in GR[k]:
        if kind == 'fix': L.append(f"| {k.title()} | {n:,} | {why} |")
L += [f"| **Total** | **{KT['fix']:,}** | |", "",
      f"Applying them takes coverage to about **{pct(tot['with'] + FIX, tot['props'])}** of all properties ({tot['bld_with'] + FIX:,} / {tot['bld']:,} = {pct(tot['bld_with'] + FIX, tot['bld'])} of buildings). Also queued for v12: the Fuquay-Varina legacy trade harvest (running; adds history to covered properties), ~6,300 recovered Apex 1999–2006 rows (mostly covered properties), the Morrisville 'TENT' filter fix, and the build fix that reads the county superset parcel table.", ""]
REC = ('P15',)
L += ["### F. Coverage projection (% of all properties with a permit)", "",
      "Built from §C. **v12** = v11 + the approved-rule fixes (§E). **Recommended** = v12 + the decisions recommended for acceptance in §D (account-number trace P15; the archived Wake Tax workbooks, D37, and the street-suffix spellings, D38, are accepted and counted in v12). **All decisions** = v12 + every 'Needs a decision' building (incl. the condo rule P7, ~6,800); this is also the ceiling under the current rules. **Max** = every building has a permit and land stays as is. Not included: Raleigh portal slices 1000–9999 (P25), +500–1,940 Raleigh properties (+0.1–0.4 pt).", "",
      "| Town | Properties | v11 | v12 | v12 + recommended | v12 + all decisions | Max (every building) |", "|---|---|---|---|---|---|---|"]
PT = C.Counter()
for k in order:
    d = T[k]; c = C.Counter()
    for kind, _, n, ref in GR[k]:
        c[kind] += n
        if kind == 'decision' and ref.split(',')[0].strip() in REC: c['rec'] += n
    v12 = d['with'] + c['fix']; vals = (d['with'], v12, v12 + c['rec'], v12 + c['decision'], d['bld'] + d['land_with'])
    for key, v in zip(('v11', 'v12', 'rec', 'all', 'max'), vals): PT[key] += v
    PT['p'] += d['props']
    L.append(f"| {k.title()} | {d['props']:,} | " + " | ".join(pct(v, d['props']) for v in vals) + " |")
L.append(f"| **Total** (excl. 5 in Clayton) | **{PT['p']:,}** | " + " | ".join(f"**{pct(PT[x], PT['p'])}** ({PT[x]:,})" for x in ('v11', 'v12', 'rec', 'all', 'max')) + " |")
L += ["", "**Reading it:** v12 adds about 1 point, almost all Raleigh condo/townhouse units. The condo rule (P7) is the only large decision (+1.5 pt); all other decisions together add about 0.5 pt. The remaining gap to the 91% maximum (~6.6 pt) is older homes whose permits are not online anywhere reachable under the rules (records requests D25, Cary Click2Gov D26, Garner legacy lookup D28 and CAPTCHA portals stay excluded). The towns with the largest reachable-vs-maximum gap are Morrisville, Cary, Wake Forest and Holly Springs (paper/legacy records before 2009–2019).", ""]
L += ["### G. v11 permits by town and data source", "",
      "Permit links (property → permit) and properties with at least one permit from that source. A property can have permits from several sources, so the property counts per source do not add up to the town total.", "",
      "| Town | Source | Permit links | Properties with a permit from it |", "|---|---|---|---|"]
for k in order:
    rs = [r for r in SRC if r['town'] == k]; first = True
    for r in rs: L.append(f"| {k.title() if first else ''} | {r['src']} | {r['links']:,} | {r['props']:,} |"); first = False
    L.append(f"| | **{k.title()} total** | **{sum(r['links'] for r in rs):,}** | **{T[k]['with']:,}** |")
ST = C.Counter()
for r in SRC: ST[r['src']] += r['links']
L += ["", "**Countywide by source (permit links):** " + "; ".join(f"{s} {n:,}" for s, n in ST.most_common()) + f". **Total {sum(ST.values()):,}.**", "",
      "**Expected maximum** if every building had a permit and land stayed as is: about 91% of all properties. Decisions taken (D#) are in §3.", "", ""]
sec = '\n'.join(L) + '\n'
p = R / 'SUMMARY.md'; s = p.read_text()
if '## Coverage summary (read first)' in s: s = re.sub(r"## Coverage summary \(read first\).*?(?=## 0\. The journey at a glance)", lambda m: sec, s, flags=re.S)
else: s = s.replace('## 0. The journey at a glance', sec + '## 0. The journey at a glance', 1)
p.write_text(s); print(sec)
