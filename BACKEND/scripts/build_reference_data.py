"""Build the colour reference dataset from the transcribed sources in app/reference/sources/.

Dev-time only (needs `pip install colour-science`); the app itself never imports colour-science.
    python scripts/build_reference_data.py

Writes the same JSON to:
    BACKEND/app/reference/reference_data.json       (seeded into the database at startup, served at /api/reference)
    FRONTEND/src/reference/reference-data.json      (bundled offline fallback for the PWA)

Conversions
- Munsell notation (NIJ Table 1) -> xyY under illuminant C via the Munsell Renotation (colour-science) -> XYZ ->
  Bradford adaptation C -> D65 -> linear sRGB.
- ColorChecker L*a*b* (D50) -> XYZ (D50) -> Bradford D50 -> D65 -> linear sRGB.
- ISCC-NBS named colours: sRGB centroid from tx4.us -> linear sRGB.
- Matching space for everything: CIELAB D65 computed from linear sRGB with the same formulas the app uses at runtime
  (app/reference/colorimetry.py and FRONTEND/src/pipeline/colour.ts), so reference and sample are compared like-for-like.
"""

from __future__ import annotations

import csv
import hashlib
import json
import math
import sys
from datetime import date
from pathlib import Path

import numpy as np

import colour  # dev-time dependency

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from app.reference.colorimetry import delta_e_2000, linear_to_lab, linear_to_srgb8, srgb8_to_linear  # noqa: E402

SRC = ROOT / "app" / "reference" / "sources"
OUT_BACKEND = ROOT / "app" / "reference" / "reference_data.json"
OUT_FRONTEND = ROOT.parent / "FRONTEND" / "src" / "reference" / "reference-data.json"
OUT_CARD = ROOT.parent / "FRONTEND" / "public" / "reference-card.svg"

OBS = colour.CCS_ILLUMINANTS["CIE 1931 2 Degree Standard Observer"]
ILL_C, ILL_D50 = OBS["C"], OBS["D50"]

SOURCES = [
    {"id": "nij-0604-01", "title": "NIJ Standard-0604.01: Color Test Reagents/Kits for Preliminary Identification of Drugs of Abuse",
     "publisher": "U.S. Department of Justice, National Institute of Justice (NCJ 183258)", "year": 2000,
     "url": "https://www.ojp.gov/pdffiles1/nij/183258.pdf",
     "note": "Table 1 final colours as Munsell notation and ISCC-NIST centroid; Table 2 detection limits; Appendix A reagents."},
    {"id": "xrite-2014", "title": "ColorChecker Classic reference data, charts made after November 2014",
     "publisher": "X-Rite (2016), via the colour-science library", "year": 2016,
     "url": "https://www.xrite.com/service-support/new_color_specifications_for_colorchecker_sg_and_classic_charts",
     "note": "CIE L*a*b*, D50, 2 degree observer."},
    {"id": "iscc-nbs", "title": "NBS/ISCC Color System centroids (sRGB)", "publisher": "tx4.us / Voluntocracy (2003)",
     "year": 2003, "url": "http://tx4.us/nbs-iscc.htm",
     "note": "Used for colours a source gives only by ISCC-NBS name, and to name measured colours."},
    {"id": "munsell-renotation", "title": "Munsell Renotation data (Newhall, Nickerson and Judd, 1943) via colour-science",
     "publisher": "colour-science", "year": 2024, "url": "https://www.colour-science.org/",
     "note": "Munsell notation to CIE xyY (illuminant C)."},
    {"id": "wikipedia-reagents", "title": "Wikipedia reagent articles (Marquis, Mandelin, Froehde, Cobalt(II) thiocyanate)",
     "publisher": "Wikipedia", "year": 2026, "url": "https://en.wikipedia.org/wiki/Marquis_reagent",
     "note": "Supplementary reactions whose colour text is an ISCC-NBS name; read 2026-12-01."},
    {"id": "fda-alco-screen", "title": "ALCO-SCREEN saliva alcohol test: FDA 510(k) K121247 and package insert",
     "publisher": "Chematics, Inc. / U.S. FDA", "year": 2013, "url": "https://fda.innolitics.com/device/K121247",
     "note": "BAC levels 0.00/0.02/0.04/0.08/0.30%; colour words cream, light green-gray, dark blue-gray. Also K111206 (Teco)."},
]


def read_csv(name: str) -> list[dict]:
    with open(SRC / name, encoding="utf-8") as f:
        return list(csv.DictReader(line for line in f if not line.startswith("#")))


def r4(v) -> list[float]:
    return [round(float(x), 4) for x in v]


def munsell_to_linear(spec: str) -> np.ndarray:
    xyY = colour.munsell_colour_to_xyY(spec.replace("N 1/", "N1.0"))
    XYZ = colour.xyY_to_XYZ(xyY)
    return colour.XYZ_to_sRGB(XYZ, illuminant=ILL_C, chromatic_adaptation_transform="Bradford", apply_cctf_encoding=False)


def lab_d50_to_linear(lab) -> np.ndarray:
    XYZ = colour.Lab_to_XYZ(np.array(lab, dtype=float), illuminant=ILL_D50)
    return colour.XYZ_to_sRGB(XYZ, illuminant=ILL_D50, chromatic_adaptation_transform="Bradford", apply_cctf_encoding=False)


def colour_entry(linear) -> dict:
    lin = np.asarray(linear, dtype=float)
    return {"srgb": linear_to_srgb8(lin), "lab": r4(linear_to_lab(lin))}


def chart_svg(patches: list[dict]) -> str:
    """Printable 24-patch chart in the ColorChecker layout, using the X-Rite reference colours as sRGB.

    Units are mm (20 mm patches, 3 mm gaps). The tap points are the OUTER corners of the patch grid, marked with
    ticks. A home print only approximates the reference colours; a genuine ColorChecker is the evidential choice.
    """
    p, g, m = 20, 3, 8
    gw, gh = 6 * p + 5 * g, 4 * p + 3 * g
    W, H = gw + 2 * m, gh + 2 * m + 6
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}mm" height="{H}mm" viewBox="0 0 {W} {H}">',
           "<!-- Generated by BACKEND/scripts/build_reference_data.py from X-Rite ColorChecker Classic reference data",
           "     (after Nov 2014, L*a*b* D50 -> sRGB D65). Print at 100% scale. Tap the outer corners of the patch grid:",
           "     top-left of dark skin, top-right of bluish green, bottom-right of black, bottom-left of white. -->",
           f'<rect width="{W}" height="{H}" fill="#1a1a1a"/>']
    for q in patches:
        x, y = m + q["col"] * (p + g), m + q["row"] * (p + g)
        r, gg, b = q["srgb"]
        out.append(f'<rect x="{x}" y="{y}" width="{p}" height="{p}" fill="rgb({r},{gg},{b})"/>')
    for cx, cy, dx, dy in ((m, m, 1, 1), (m + gw, m, -1, 1), (m + gw, m + gh, -1, -1), (m, m + gh, 1, -1)):
        out.append(f'<path d="M{cx - 2 * dx} {cy}h{-3 * dx}M{cx} {cy - 2 * dy}v{-3 * dy}" stroke="#fff" stroke-width="0.4"/>')
    out.append(f'<text x="{m}" y="{H - 4}" font-family="sans-serif" font-size="2.6" fill="#bbb">FIELD EVIDENCE LOGGER · '
               "24-PATCH CHART, COLORCHECKER LAYOUT · PRINT AT 100% · A GENUINE X-RITE COLORCHECKER IS MORE ACCURATE</text>")
    out.append("</svg>")
    return "\n".join(out) + "\n"


def main() -> None:
    iscc = {row["name"]: [int(row["r"]), int(row["g"]), int(row["b"])] for row in read_csv("iscc_nbs_centroids.csv")}
    assert len(iscc) == 267, len(iscc)

    def iscc_linear(name: str) -> np.ndarray:
        key = name.strip().lower()
        if key not in iscc:
            raise SystemExit(f"ISCC-NBS name not found: {name!r}")
        return np.array(srgb8_to_linear(iscc[key]))

    substances = {}
    for row in read_csv("substances.csv"):
        substances.setdefault(row["analyte"], row)
    sub_out = {}
    for row in substances.values():
        sub_out[row["id"]] = {"id": row["id"], "name": row["name"], "group": row["group"], "class": row["class"]}

    reagents = read_csv("reagents.csv")
    by_code = {r["nij_code"]: r["id"] for r in reagents if r["nij_code"]}
    limits = {(r["reagent"], r["analyte"]): float(r["limit_ug"]) for r in read_csv("nij_0604_01_table2_detection_limits.csv")}

    reactions: list[dict] = []
    checks: list[float] = []

    def add(kit, analyte, colour_name, lin, *, step=1, evidence, source, munsell=None, iscc_no=None, usual=False,
            phase=None, note=None, limit=None, bac=None):
        sub = substances[analyte]["id"]
        rid = f"{kit}:{sub}:{step}" + (f":{phase}" if phase else "")
        entry = {"id": rid, "kit": kit, "substance": sub, "colourName": colour_name.capitalize(), "step": step,
                 "evidence": evidence, "source": source, **colour_entry(lin)}
        for k, v in (("munsell", munsell), ("iscc", iscc_no), ("phase", phase), ("note", note), ("limitUg", limit), ("bac", bac)):
            if v not in (None, ""):
                entry[k] = v
        if usual:
            entry["usual"] = True
        reactions.append(entry)
        return entry

    # NIJ Table 1: measured Munsell chips.
    for row in read_csv("nij_0604_01_table1.csv"):
        kit = by_code[row["reagent"]]
        lin = munsell_to_linear(row["munsell"])
        e = add(kit, row["analyte"], row["colour"], lin, step=int(row["step"]), evidence="munsell", source="nij-0604-01",
                munsell=row["munsell"], iscc_no=int(row["iscc"]), usual=row["usual"] == "1", phase=row["phase"] or None,
                note=row["name_note"] or None, limit=limits.get((row["reagent"], row["analyte"])))
        # Cross-check: the Munsell chip should sit inside its ISCC-NBS category.
        checks.append(delta_e_2000(e["lab"], linear_to_lab(iscc_linear(row["colour"]))))

    # Supplementary named colours.
    not_detected = []
    for row in read_csv("supplementary_reactions.csv"):
        kit = by_code[row["reagent"]]
        sub = substances[row["analyte"]]["id"]
        if row["no_reaction"] == "1":
            not_detected.append({"kit": kit, "substance": sub, "source": "wikipedia-reagents", "note": row["mapped_from"]})
            continue
        add(kit, row["analyte"], row["colour"], iscc_linear(row["colour"]), step=int(row["step"]), evidence="named",
            source="wikipedia-reagents", note=row["mapped_from"] or None)

    # Reagent blanks, where a source states the reagent's own colour.
    for r in reagents:
        if r["blank_colour"] and r["kind"] == "drug":
            add(r["id"], "Reagent blank", r["blank_colour"], iscc_linear(r["blank_colour"]), evidence="named",
                source="wikipedia-reagents", note=r["blank_source"])

    # Saliva alcohol strip: named endpoints, CIELAB interpolation between them on a log(BAC) scale.
    alc = read_csv("saliva_alcohol.csv")
    named = {float(r["bac_percent"]): r for r in alc if r["colour"]}
    lab_lo, lab_hi = linear_to_lab(iscc_linear(named[0.02]["colour"])), linear_to_lab(iscc_linear(named[0.30]["colour"]))
    for r in alc:
        bac = float(r["bac_percent"])
        if r["colour"]:
            add("saliva_alcohol", r["analyte"], r["colour"], iscc_linear(r["colour"]), evidence="named",
                source="fda-alco-screen", note=r["mapped_from"], bac=bac)
        else:
            t = (math.log(bac) - math.log(0.02)) / (math.log(0.30) - math.log(0.02))
            lab = [a + (b - a) * t for a, b in zip(lab_lo, lab_hi)]
            XYZ = colour.Lab_to_XYZ(np.array(lab), illuminant=colour.CCS_ILLUMINANTS["CIE 1931 2 Degree Standard Observer"]["D65"])
            lin = colour.XYZ_to_RGB(XYZ, colour.RGB_COLOURSPACES["sRGB"], illuminant=OBS["D65"], apply_cctf_encoding=False)
            e = add("saliva_alcohol", r["analyte"], f"between light greenish gray and dark bluish gray", lin,
                    evidence="interpolated", source="fda-alco-screen",
                    note=f"No published colour words for {bac:.2f}%; interpolated in CIELAB (log BAC, t={t:.2f}).", bac=bac)
            e["lab"] = r4(lab)

    # ColorChecker 24.
    patches = []
    for row in read_csv("colorchecker24_xrite_2014.csv"):
        lab50 = [float(row["L"]), float(row["a"]), float(row["b"])]
        lin = lab_d50_to_linear(lab50)
        patches.append({"index": int(row["index"]), "name": row["name"], "row": int(row["row"]), "col": int(row["col"]),
                        "labD50": lab50, "linear": r4(lin), **colour_entry(lin)})

    kits = []
    for r in reagents:
        kits.append({"id": r["id"], "nijCode": r["nij_code"] or None, "name": r["name"], "kind": r["kind"],
                     "preparation": r["preparation"], "detects": [d.strip() for d in r["detects"].split(",")],
                     "reactions": sum(1 for x in reactions if x["kit"] == r["id"])})

    used = {x["substance"] for x in reactions} | {x["substance"] for x in not_detected}
    data = {
        "colourSpace": "Matching in CIELAB (D65) from linear sRGB; distance CIEDE2000.",
        "sources": SOURCES,
        "chart": {"id": "colorchecker24-2014", "name": "ColorChecker Classic 24 (X-Rite, after Nov 2014)",
                  "rows": 4, "cols": 6, "source": "xrite-2014", "patches": patches},
        "kits": kits,
        "substances": [s for s in sub_out.values() if s["id"] in used],
        "reactions": reactions,
        "notDetected": not_detected,
        "iscc": [{"name": n, "srgb": rgb, "lab": r4(linear_to_lab(np.array(srgb8_to_linear(rgb))))} for n, rgb in iscc.items()],
    }
    digest = hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()[:10]
    data = {"version": f"{date.today().isoformat()}-{digest}", **data}

    OUT_BACKEND.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    OUT_FRONTEND.parent.mkdir(parents=True, exist_ok=True)
    OUT_FRONTEND.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    OUT_CARD.write_text(chart_svg(patches), encoding="utf-8")

    c = np.array(checks)
    print(f"version {data['version']}")
    print(f"kits {len(kits)}, substances {len(data['substances'])}, reactions {len(reactions)} "
          f"(munsell {sum(x['evidence'] == 'munsell' for x in reactions)}, named {sum(x['evidence'] == 'named' for x in reactions)}, "
          f"interpolated {sum(x['evidence'] == 'interpolated' for x in reactions)}), not-detected notes {len(not_detected)}, "
          f"chart patches {len(patches)}, ISCC-NBS names {len(iscc)}")
    print(f"NIJ Munsell chip vs its ISCC-NBS centroid, CIEDE2000: median {np.median(c):.1f}, 90th pct {np.percentile(c, 90):.1f}, max {c.max():.1f}")
    for p in patches[:3] + patches[18:20]:
        print(f"  patch {p['index']:2d} {p['name']:<22} sRGB {p['srgb']}")


if __name__ == "__main__":
    main()
