"""
Defect types handled by the corrective-action module, and the evidence each one needs.

Codes match the QC cumulative rejection report where the report has one
(SK, PS, BH ...). CHEM / HARD / MICRO / MECH are lab rejections with no report code.

Each evidence item is either essential (the analysis is weak without it) or
supporting. Nothing blocks a plan: gaps are reported to the engineer and to Claude.
"""

from __future__ import annotations

# key: (label, what to provide)
ITEMS: dict[str, tuple[str, str]] = {
    "photos": ("Defect photographs", "Overall view, close-up with scale, and a cut section if available"),
    "location": ("Defect location", "Where on the part, which side of the mould, which cavity number; marked-up sketch if possible"),
    "history": ("Rejection history", "Quantity by date, heat, shift and cavity. Shows whether the defect is constant or comes in batches"),
    "changes": ("Recent process changes", "Any change in material, supplier, tooling, operator, parameters or equipment before the defect rose"),
    "drawing": ("Part drawing", "Casting drawing with section thicknesses, tolerances and critical areas"),
    "method": ("Gating and feeding layout", "Method card: sprue, runner, ingate and feeder sizes, yield, chills, simulation output"),
    "pouring": ("Pouring temperature and time", "First and last mould temperature, seconds per mould, ladle size"),
    "melting": ("Melting log", "Charge mix, superheat and tapping temperature, holding time, slagging practice"),
    "chemistry": ("Spectrometer report", "C, Si, Mn, P, S, Cu, Cr, Mg and trace elements for good and rejected heats, with the specified range"),
    "treatment": ("Mg treatment and inoculation", "Nodulariser and inoculant type and %, treatment temperature, time from treatment to last mould"),
    "sand": ("Resin-coated sand report", "Resin %, LOI, hot and cold tensile strength, melting point, AFS grain fineness, gas evolution"),
    "shell": ("Shell-making parameters", "Pattern plate temperature, dwell and cure time, shell thickness and weight"),
    "closing": ("Mould closing and backing", "Adhesive, clamping, backing material (shot or sand), compaction, mould condition before pouring"),
    "core": ("Core details", "Core process, resin %, cure, coating and drying, storage time, core dimension check"),
    "venting": ("Venting arrangement", "Vent positions and sizes in shell, core and core prints"),
    "filter": ("Filter and slag control", "Filter type, pore size and position; skimming and ladle cleaning practice"),
    "cooling": ("Cooling and knock-out", "Time from pouring to knock-out, casting temperature at knock-out, cooling method"),
    "hardness": ("Hardness report", "Readings, test location, scale and the specified range, for good and rejected parts"),
    "micro": ("Microstructure report", "Nodularity, nodule count or flake type, pearlite and ferrite %, carbides, with micrographs"),
    "tensile": ("Mechanical test report", "UTS, yield and elongation with the specified minimums and test bar type"),
    "heat_treatment": ("Heat treatment record", "Cycle chart, furnace loading, soak time and cooling rate, if the part is heat treated"),
    "section_ndt": ("Section or NDT report", "Cut-section, X-ray, UT or dye-penetrant result showing defect size, depth and shape"),
    "inclusion": ("Inclusion analysis", "SEM/EDS or micrograph identifying sand, slag or dross"),
    "dimension": ("Dimensional report", "Measured values against drawing, by cavity"),
    "tooling": ("Pattern and core box condition", "Shots since last service, wear, alignment pins, ejector condition"),
    "finishing": ("Shot blast and fettling parameters", "Shot size, cycle time, loading, knock-off and grinding method"),
    "machining": ("Machining findings", "Operation and depth at which the defect appears, machining allowance, fixture locations"),
    "leak": ("Leak test report", "Test pressure, leak path location and rejection count"),
}

COMMON = ["photos", "location", "history"]

# code: (name, essential items, supporting items)
_DEFECTS: dict[str, tuple[str, list[str], list[str]]] = {
    "CHEM": ("Chemistry out of specification", ["history", "chemistry", "melting", "treatment"], ["changes", "micro", "hardness"]),
    "HARD": ("Hardness out of specification", ["history", "hardness", "chemistry", "micro", "cooling"], ["treatment", "heat_treatment", "drawing", "changes"]),
    "MICRO": ("Microstructure not to specification", ["history", "micro", "chemistry", "treatment"], ["cooling", "melting", "heat_treatment", "changes"]),
    "MECH": ("Mechanical properties low", ["history", "tensile", "chemistry", "micro"], ["treatment", "cooling", "heat_treatment", "changes"]),
    "PS": ("Pin holes", COMMON + ["sand", "pouring", "chemistry"], ["melting", "core", "venting", "treatment", "section_ndt", "changes"]),
    "BH": ("Blow holes", COMMON + ["sand", "core", "venting", "pouring"], ["shell", "method", "section_ndt", "melting", "changes"]),
    "SK": ("Shrinkage", COMMON + ["method", "chemistry", "pouring"], ["section_ndt", "drawing", "treatment", "closing", "changes"]),
    "INC": ("Inclusion (slag / dross)", COMMON + ["method", "filter", "pouring"], ["inclusion", "treatment", "melting", "changes"]),
    "SD": ("Sand", COMMON + ["sand", "shell", "method"], ["closing", "core", "pouring", "inclusion", "changes"]),
    "SC": ("Shell crack", COMMON + ["shell", "sand", "closing"], ["tooling", "pouring", "method", "changes"]),
    "SO": ("Shell open", COMMON + ["closing", "shell"], ["tooling", "sand", "pouring", "method", "changes"]),
    "CS": ("Cold shut", COMMON + ["pouring", "method", "chemistry"], ["melting", "venting", "drawing", "changes"]),
    "CM": ("Cold metal", COMMON + ["pouring", "melting"], ["chemistry", "method", "changes"]),
    "SP": ("Short pour", COMMON + ["pouring", "method"], ["melting", "closing", "changes"]),
    "MF": ("Misrun", COMMON + ["pouring", "method", "chemistry"], ["venting", "drawing", "melting", "changes"]),
    "MRC": ("Misrun core", COMMON + ["core", "pouring", "method"], ["venting", "chemistry", "changes"]),
    "CD": ("Core defect", COMMON + ["core", "sand"], ["tooling", "venting", "pouring", "changes"]),
    "CDD": ("Core damage", COMMON + ["core", "closing"], ["tooling", "method", "changes"]),
    "CDM": ("Core dimension", COMMON + ["core", "dimension", "tooling"], ["drawing", "changes"]),
    "DIM": ("Dimensional / mismatch", COMMON + ["dimension", "drawing", "tooling"], ["closing", "shell", "core", "changes"]),
    "CRK": ("Casting crack / hot tear", COMMON + ["chemistry", "cooling", "method"], ["section_ndt", "drawing", "finishing", "core", "changes"]),
    "CL": ("Casting leak", COMMON + ["leak", "method", "section_ndt"], ["chemistry", "pouring", "core", "machining", "changes"]),
    "RS": ("Rough surface / metal penetration", COMMON + ["sand", "pouring", "shell"], ["core", "finishing", "changes"]),
    "EXM": ("Extra material / flash", COMMON + ["closing", "tooling"], ["shell", "pouring", "changes"]),
    "SB": ("Shot blasting", COMMON + ["finishing"], ["hardness", "drawing", "changes"]),
    "FR": ("Fettling / grinding", COMMON + ["finishing"], ["drawing", "method", "changes"]),
    "BD": ("Broken / dent / handling damage", COMMON + ["finishing"], ["cooling", "micro", "chemistry", "changes"]),
    "MC": ("Machining rejection", COMMON + ["machining", "drawing"], ["dimension", "hardness", "section_ndt", "changes"]),
    "OTHERS": ("Other", COMMON + ["changes"], ["drawing", "method", "chemistry", "pouring", "sand", "section_ndt"]),
}

DEFECTS = {code: name for code, (name, _, _) in _DEFECTS.items()}


def checklist(codes: list[str]) -> list[dict]:
    """Merged evidence list for a set of defects; an item essential to any defect is essential."""
    essential: list[str] = []
    supporting: list[str] = []
    for code in codes:
        _, ess, sup = _DEFECTS[code]
        essential += [k for k in ess if k not in essential]
        supporting += [k for k in sup if k not in supporting]
    supporting = [k for k in supporting if k not in essential]
    return [
        {"key": k, "label": ITEMS[k][0], "hint": ITEMS[k][1], "essential": k in essential}
        for k in essential + supporting
    ]


def catalogue() -> list[dict]:
    return [{"code": c, "name": n} for c, n in DEFECTS.items()]
