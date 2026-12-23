"""Prepared rows (kit preparedPermitRowSchema) for Princeton and Prosper EnerGov permits already harvested,
so the kit's snapshot can measure and apply its address link rules. Usage: python3 -I bin/prep-energov-relink.py <run dir>"""
import json, os, re, sys
RUN = os.path.abspath(sys.argv[1]); D = os.path.join(RUN, "data", "permits-portals"); B = os.path.join(RUN, "data", "permits-bulk")
HOST = {"princeton": "princetontx-energovweb.tylerhost.net", "prosper": "prospertx-energovweb.tylerhost.net"}
SUF = {"ST","DR","LN","RD","CT","AVE","BLVD","PKWY","TRL","WAY","CIR","PL","TER","HWY","LOOP","PATH","XING","CV","PT","RUN","PASS","DRIVE","LANE","STREET","ROAD","COURT","AVENUE","TRAIL","CIRCLE","PLACE","PARKWAY"}
def day(v):
    m = re.match(r"^(\d{4}-\d{2}-\d{2})", v or ""); return m.group(1) if m else None
for city, host in HOST.items():
    n = 0
    with open(os.path.join(B, f"{city}-energov-rows.ndjson"), "w") as out:
        for line in open(os.path.join(D, city, "permits.jsonl")):
            x = json.loads(line); a = x.get("Address") or {}
            l1, l2, typ = (a.get("AddressLine1") or "").strip(), (a.get("AddressLine2") or "").strip(), (a.get("StreetTypeName") or "").strip()
            words = l2.upper().split()
            street = l2 if (words and words[-1] in SUF) or not typ else f"{l2} {typ}"
            addr = " ".join(p for p in [l1, (a.get("PreDirection") or "").strip(), street, (a.get("PostDirection") or "").strip()] if p) or None
            if addr and a.get("UnitOrSuite"): addr += f" UNIT {a['UnitOrSuite'].strip()}"
            z = (a.get("PostalCode") or "")[:5]
            out.write(json.dumps({
                "id": x["CaseId"], "permitNumber": x.get("CaseNumber"),
                "permitType": " ".join(t for t in [x.get("CaseType"), x.get("CaseWorkclass")] if t) or None,
                "status": x.get("CaseStatus"), "description": x.get("Description"),
                "issued": day(x.get("IssueDate")), "applied": day(x.get("ApplyDate")), "finaled": day(x.get("FinalDate")),
                "address": addr, "zip": z if re.match(r"^7\d{4}$", z) else None,
                "parcel": (x.get("MainParcel") or "").strip() or None,
                "sourceUrl": f"https://{host}/apps/selfservice#/permit?caseId={x['CaseId']}",
            }) + "\n"); n += 1
    print(city, n)
plan = json.load(open(os.path.join(B, "plan.json")))
plan["parcelPolygons"] = None; plan.pop("parcelPolygons"); plan.pop("parcelProperty", None)
plan["linkRules"] = ["parcel"]
plan["sources"] = [{"sourceKey": f"{c}-energov", "sourceSystem": f"{c.title()} EnerGov self-service", "jurisdictionKey": c,
                    "rows": f"{c}-energov-rows.ndjson"} for c in HOST]
json.dump(plan, open(os.path.join(B, "plan-relink-measure.json"), "w"), indent=1)
