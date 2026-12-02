"""Wave-2 permit type/status rules: the wave-1 rules first (build_pilot_rules), then extra
patterns for case types the EnerGov / MyGov / CityView / Vertex sources use. Unknown stays null."""
import re
from build_pilot_rules import classify, STATUS

EXTRA_TYPES = [
    (r"zoning verification", "ZoningVerificationLetter", None), (r"rezon|zoning change|zoning case", "Rezoning", None),
    (r"variance", "Variance", None), (r"tree|vegetation", "VegetationRemoval", None), (r"backflow|water heater", "Plumbing", None),
    (r"swimming", "PoolSpaInstallation", None), (r"mobile home|manufactured home", "MobileHomeRV", None),
    (r"screen enclosure", "ScreenEnclosure", None), (r"awning|shutter", "ShutterAwning", None),
    (r"curb cut|approach", "DrivewayPermit", None), (r"right[- ]of[- ]way|\brow\b|street cut|excavation in", "RightOfWayPermit", None),
    (r"grading|land disturb|site work|site development|civil|storm ?water|floodplain", "SiteDevelopment", None),
    (r"mechanical|a/c|air condition|furnace", "MechanicalHVAC", None), (r"electrical|electric", "Electrical", None),
    (r"plumbing", "Plumbing", None), (r"re-?roof|roofing", "Roofing", None), (r"utility connection|water tap|sewer tap", "UtilitiesConnection", None),
    (r"building|residential|commercial|remodel|accessory|shed|carport|garage|patio", None, None),
]
EXTRA_STATUS = {
    "final": "Completed", "finaled": "Completed", "completed": "Completed", "complete": "Completed", "closed": "Completed",
    "certificate issued": "Completed", "co issued": "Completed",
    "voided": "Cancelled", "canceled": "Cancelled", "denied": "Cancelled", "revoked": "Cancelled", "rejected": "Cancelled",
    "suspended": "OnHold", "hold": "OnHold",
    "permit(s) issued": "Permitted", "issued": "Permitted", "active": "InProgress", "in progress": "InProgress",
    "inspections": "InProgress", "inspection": "InProgress",
    "submitted": "Planned", "pending": "Planned", "applied": "Planned", "received": "Planned", "plan review": "Planned",
    "in plan check": "Planned", "in plan review": "Planned", "returned for correction": "Planned",
    "submittals incomplete": "Planned", "under review": "Planned", "approved": "Planned", "ready to issue": "Planned",
    # Sunnyvale iWorQ
    "final/pass": "Completed", "complete/closed": "Completed", "stop work": "OnHold",
    "awaiting submittal": "Planned", "waiting for payment": "Planned", "online submission": "Planned",
    "approved - not issued": "Planned",
    # Balch Springs CivicGov
    "abandoned": "Cancelled", "portal submitted": "Planned", "approved with conditions": "Planned",
    "unpaid application": "Planned",
}


def classify2(ptype, wclass, desc=None):
    t, a = classify(ptype, wclass)
    if t is not None or a is not None:
        return t, a
    s = " ".join(x for x in [ptype or "", wclass or ""]).lower()
    commercial = "commercial" in s or "(comm" in s or re.search(r"\(c\)", s) is not None
    for pat, tt, aa in EXTRA_TYPES:
        if re.search(pat, s):
            if tt is None:
                tt = "CommercialConstruction" if commercial else ("ResidentialConstruction" if "residential" in s else "GeneralBuilding")
            return tt, aa
    return None, None


def status2(st):
    k = (st or "").strip().lower()
    return STATUS.get(k) or EXTRA_STATUS.get(k)
