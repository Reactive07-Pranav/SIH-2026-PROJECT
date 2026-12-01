"""Identify a reaction colour against one reagent kit's references. Mirrors FRONTEND/src/pipeline/identify.ts.

Method (deliberately simple):
1. Distance from the sample (CIELAB D65) to every reference colour of the chosen kit, in CIEDE2000. References outside
   sRGB are compared as a camera records them (reachable_lab), since no phone photo can hold the rest.
2. Nothing within MATCH_MAX            -> inconclusive ("no listed reaction matches").
3. Candidates = every reference within (best + WINDOW). They cannot be told apart by colour.
4. All candidates are drugs            -> positive (and the candidate list says which).
   All candidates are other substances -> negative.
   A mix of both                       -> inconclusive, naming both, because the colour cannot decide.
Poor calibration widens WINDOW, so an uncertain photo can only make a verdict more cautious, never bolder.
"""

from __future__ import annotations

from collections.abc import Sequence
from functools import lru_cache

from app.reference.colorimetry import delta_e_2000, reachable_lab

# NIJ Munsell chips sit a median 5 and at most ~10 (90th pct) CIEDE2000 from their ISCC-NBS category centre, so a
# reaction colour within 15 is plausibly "that colour"; beyond it the photo matches nothing listed.
MATCH_MAX = 15.0
# References closer to each other than this are treated as the same colour for the verdict.
WINDOW = 6.0


@lru_cache(maxsize=4096)
def _camera_lab(lab: tuple[float, ...]) -> tuple[float, ...]:
    return tuple(reachable_lab(lab))


def match_lab(reaction: dict) -> tuple[float, ...]:
    """What a calibrated phone photo of this reaction reads (the source colour, floored into sRGB)."""
    return _camera_lab(tuple(reaction["lab"]))


def identify(lab: Sequence[float], kit: str, reactions: list[dict], substances: dict[str, dict],
             calibration_error: float = 0.0) -> dict:
    refs = [r for r in reactions if r["kit"] == kit]
    if not refs:
        raise ValueError(f"Unknown kit {kit!r}")
    scored = sorted(((delta_e_2000(lab, match_lab(r)), r) for r in refs), key=lambda x: x[0])
    window = WINDOW + max(0.0, calibration_error - 2.0)

    # One row per substance: its closest reference colour.
    per_sub: dict[str, tuple[float, dict]] = {}
    for d, r in scored:
        per_sub.setdefault(r["substance"], (d, r))
    ranked = sorted(per_sub.values(), key=lambda x: x[0])

    best_d = ranked[0][0]
    candidates = [(d, r) for d, r in ranked if d <= min(MATCH_MAX, best_d + window)]

    def row(d: float, r: dict) -> dict:
        s = substances.get(r["substance"], {})
        return {"substance": r["substance"], "name": s.get("name", r["substance"]), "group": s.get("group", "other"),
                "deltaE": round(d, 2), "reaction": r["id"], "colourName": r["colourName"], "srgb": r["srgb"],
                **({"bac": r["bac"]} if "bac" in r else {})}

    nearest = {g: next((round(d, 2) for d, r in ranked if substances.get(r["substance"], {}).get("group") == g), None)
               for g in ("drug", "other")}

    if best_d > MATCH_MAX:
        verdict, reason = "inconclusive", "no-match"
    else:
        groups = {substances.get(r["substance"], {}).get("group", "other") for _, r in candidates}
        verdict, reason = ("positive", "drug") if groups == {"drug"} else ("negative", "other") if groups == {"other"} else ("inconclusive", "mixed")

    return {
        "kit": kit,
        "verdict": verdict,
        "reason": reason,
        "deltaE": round(best_d, 2),
        "best": row(*ranked[0]),
        "candidates": [row(d, r) for d, r in candidates],
        "ranked": [row(d, r) for d, r in ranked[:8]],
        "nearestDrug": nearest["drug"],
        "nearestOther": nearest["other"],
        "window": round(window, 2),
    }
