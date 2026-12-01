"""Generate uploadable test photos: a 24-patch ColorChecker beside a test colour, under a colour cast.

Usage (needs Pillow):  python scripts/make_test_card.py [out_dir]      default out_dir: public/test-cards
Pick the matching kit on the Capture screen, then "Use a saved photo".
Tap order: the OUTER corners of the patch grid (TL of dark skin, TR of bluish green, BR of black, BL of white),
then the centre of the test colour. The script prints the exact tap points.

Every test colour comes from src/reference/reference-data.json (NIJ Standard-0604.01 Munsell colours, alcohol strip
levels), and the chart from the X-Rite reference values, so a correct pipeline must recover them.
"""
import json
import sys
import zipfile
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

HERE = Path(__file__).resolve().parents[1]
DATA = json.loads((HERE / "src" / "reference" / "reference-data.json").read_text(encoding="utf-8"))
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "public" / "test-cards"

W, H = 1200, 1000
X0, Y0, P, G = 150, 60, 120, 14          # chart origin, patch size, gap (px)
PAD_C, PAD_R = (600, 830), 55
TESTS = [  # (kit, reaction id): what to put on the pad
    ("marquis", "marquis:heroin:1"), ("marquis", "marquis:blank:1"), ("simons", "simons:methamphetamine:1"),
    ("duquenois_levine", "duquenois_levine:thc:3:chloroform"), ("mandelin", "mandelin:cocaine:1"),
    ("cobalt_thiocyanate", "cobalt_thiocyanate:cocaine:1"), ("saliva_alcohol", "saliva_alcohol:bac_008:1"),
    ("saliva_alcohol", "saliva_alcohol:bac_000:1"),
]
CASTS = {"warm": (1.18, 1.0, 0.7), "cool": (0.85, 1.0, 1.2), "dim": (0.55, 0.55, 0.55), "bright": (1.12, 1.12, 1.12)}


def lit(rgb, cast):
    def lin(c):
        s = c / 255
        return s / 12.92 if s <= 0.04045 else ((s + 0.055) / 1.055) ** 2.4

    def enc(v):
        v = min(1.0, max(0.0, v))
        return round(255 * (v * 12.92 if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055))
    return tuple(enc(lin(c) * k + 0.004) for c, k in zip(rgb, cast))


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    reactions = {r["id"]: r for r in DATA["reactions"]}
    noise = Image.effect_noise((W, H), 6).convert("RGB")
    for kit, rid in TESTS:
        pad = reactions[rid]["srgb"]
        for name, cast in CASTS.items():
            im = Image.new("RGB", (W, H), lit((96, 90, 82), cast))
            d = ImageDraw.Draw(im)
            d.rectangle([X0 - 16, Y0 - 16, X0 + 6 * P + 5 * G + 16, Y0 + 4 * P + 3 * G + 16], fill=lit((24, 24, 24), cast))
            for p in DATA["chart"]["patches"]:
                x, y = X0 + p["col"] * (P + G), Y0 + p["row"] * (P + G)
                d.rectangle([x, y, x + P - 1, y + P - 1], fill=lit(p["srgb"], cast))
            d.rectangle([PAD_C[0] - 120, PAD_C[1] - 110, PAD_C[0] + 120, PAD_C[1] + 110], fill=lit((245, 245, 240), cast))
            d.ellipse([PAD_C[0] - PAD_R, PAD_C[1] - PAD_R, PAD_C[0] + PAD_R, PAD_C[1] + PAD_R], fill=lit(pad, cast))
            im = ImageChops.add(im, noise, scale=1.0, offset=-128)  # zero-mean sensor noise
            sub = reactions[rid]["substance"]
            im.save(OUT / f"test-{kit}-{sub}-{name}.jpg", quality=92)  # a phone-like JPEG, ~10x smaller than PNG
    gw, gh = 6 * P + 5 * G, 4 * P + 3 * G
    with zipfile.ZipFile(OUT.parent / f"{OUT.name}.zip", "w") as z:  # one download for a phone
        for f in sorted(OUT.glob("test-*.jpg")):
            z.write(f, f.name)
    print(f"wrote {len(TESTS) * len(CASTS)} photos to {OUT} (+ {OUT.name}.zip)")
    print("tap order: TL", (X0, Y0), "TR", (X0 + gw, Y0), "BR", (X0 + gw, Y0 + gh), "BL", (X0, Y0 + gh), "test", PAD_C)


if __name__ == "__main__":
    main()
