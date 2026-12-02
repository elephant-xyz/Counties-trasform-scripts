"""Record type / status rules for issuer permits (shared by issuer_permits.py and reviews)."""
import re

# record type -> (improvement_type, improvement_action); first matching rule wins
TYPE_RULES = [
    (r"Demolition", "Demolition", "Remove"),
    (r"Roof", "Roofing", None),
    (r"Mechanical|HVAC|A/C|Air Cond", "MechanicalHVAC", None),
    (r"Generator|Low Voltage|Burglar Alarm|Electric", "Electrical", None),
    (r"Plumbing", "Plumbing", None),
    (r"\bGas\b|LP Gas|Medical Gas", "GasInstallation", None),
    (r"Solar", "Solar", None),
    (r"Pool|Spa\b", "PoolSpaInstallation", None),
    (r"Screen", "ScreenEnclosure", None),
    (r"Fence", "Fencing", None),
    (r"Dock|Seawall|Boat|Marine", "DockAndShore", None),
    (r"Fire|Sprinkler|Ansul|Kitchen Hood", "FireProtectionSystem", None),
    (r"Window|Door|Shutter", "ExteriorOpeningsAndFinishes", None),
    (r"Mobile Home|Manufactured|Modular", "MobileHomeRV", None),
    (r"Irrigation", "LandscapeIrrigation", None),
    (r"Tree Removal|Vegetation", "VegetationRemoval", "Remove"),
    (r"Utility Application|Water|Sewer", "UtilitiesConnection", None),
    (r"Site Trade|Site Development|Right of Way|Driveway|Sidewalk", "SiteDevelopment", None),
    (r"New Construction and Additions", None, None),  # resolved below by Residential / Commercial
    (r"^Addition", "BuildingAddition", "Addition"),
    (r"Accessory Dwelling|One or Two Family|Single Family|Townhouse|Multi-Family", "ResidentialConstruction", "New"),
    (r"Commercial New Building|Commercial Buildings|Communication Tower", "CommercialConstruction", "New"),
    (r"Alteration|Renovation|Remodel|Modification", "GeneralBuilding", "Alteration"),
    (r"Sign", "CommercialConstruction", None),
    (r"Commercial", "CommercialConstruction", None),
    (r"Slab|Foundation", "GeneralBuilding", "New"),
    (r"Building|Miscellaneous|Accessory|Shed", "GeneralBuilding", None),
]
STATUS = [
    (r"Disapproved|Withdrawn|Void|Cancel|Denied|Revoked", "Cancelled"),
    (r"Administrative", None),
    (r"^Complete|^Closed|Final", "Completed"),
    (r"Issued|^Active|^Approved|Permitted", "Permitted"),
    (r"In Process|In Progress|Awaiting|Pending|Submitted|Received", "InProgress"),
]
SKIP_TYPE = re.compile(r"Add Contractor|Add Contact|Extension|Revision|Certificate of|Partial CO|Contractor Registration|Business Tax|"
                       r"Consultation|Pre-Application|Preliminary Plan|Site Plan Review|Alternative Methods|Complaint|Code Case|Tree Case|"
                       r"Admin Payments|Flood Verification|Recertification|Stop Work|Zoning|Variance", re.I)
SKIP_PREFIX = ("BLDLP-", "BLDEXT-", "BLDCO-", "BLDCC-", "HC-BLDLP-", "HC-BLDEXT-")


def classify(rtype):
    r = rtype or ""
    if re.search(r"New Construction and Additions", r, re.I):  # mixed new builds and additions: type only
        return ("CommercialConstruction" if re.search("Commercial", r, re.I) else "ResidentialConstruction"), None
    for pat, t, a in TYPE_RULES:
        if re.search(pat, r, re.I):
            return t, a
    return None, None


def status(s):
    for pat, v in STATUS:
        if re.search(pat, (s or "").strip(), re.I):
            return v
    return None  # e.g. Expired: not a lexicon status


def mdy(s):
    m = re.match(r"(\d\d)/(\d\d)/(\d{4})", s or "")
    return f"{m.group(3)}-{m.group(1)}-{m.group(2)}" if m else None


