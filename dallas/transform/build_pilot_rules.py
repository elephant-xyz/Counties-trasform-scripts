"""Permit type/status rules shared by the pilot and full builds."""
import re

TYPE_RULES = [
    (r"solar|photovoltaic", "Solar", None), (r"roof", "Roofing", None), (r"plumb|water heater|sewer", "Plumbing", None),
    (r"electric|meter base|generator", "Electrical", None), (r"mechanic|hvac", "MechanicalHVAC", None),
    (r"gas line|gas test", "GasInstallation", None), (r"pool|spa", "PoolSpaInstallation", None),
    (r"demoli", "Demolition", "Remove"), (r"fence", "Fencing", None), (r"irrigation", "LandscapeIrrigation", None),
    (r"fire", "FireProtectionSystem", None), (r"drive approach|driveway|sidewalk|flatwork|paving", "DrivewayPermit", None),
    (r"window|siding|door", "ExteriorOpeningsAndFinishes", None), (r"right of way|row permit", "RightOfWayPermit", None),
    (r"clearing|grubbing|earthwork|grading", "SiteDevelopment", None), (r"foundation repair", None, "Repair"),
    (r"accessory|patio cover|deck|retaining wall|sign|banner", "GeneralBuilding", None),
    (r"new (single family|construction|commercial)|new$|shell building", None, "New"),
    (r"addition", None, "Addition"), (r"alteration|remodel|renovation|interior finish|foundation only", None, "Alteration"),
]


def classify(ptype, wclass):
    s = " ".join(x for x in [ptype or "", wclass or ""])
    sl = s.lower()
    commercial = "commercial" in sl or "(comm" in sl
    for pat, t, a in TYPE_RULES:
        if re.search(pat, sl):
            if t is None:
                t = "CommercialConstruction" if commercial else "ResidentialConstruction"
            return t, a
    return None, None


STATUS = {"issued": "Permitted", "complete": "Completed", "finaled": "Completed", "closed": "Completed",
          "void": "Cancelled", "cancelled": "Cancelled", "withdrawn": "Cancelled", "expired": "Cancelled",
          "on hold": "OnHold", "stop work order": "OnHold", "in review": "Planned"}


