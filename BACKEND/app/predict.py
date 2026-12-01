"""Quick scan: an UNCALIBRATED server-side colour check of an uploaded photo against one reagent kit.

Not evidence. There is no colour card, so lighting and camera colour go uncorrected; the app says so on screen.
It uses the same reference data and matching method as the calibrated on-device pipeline.
"""

from __future__ import annotations

import io
import statistics

from PIL import Image

from app.reference.colorimetry import srgb8_to_lab
from app.reference.identify import MATCH_MAX, identify

MAX_PIXELS = 40_000_000  # ~8K×5K; blocks decompression bombs before decoding


def predict_image(data: bytes, kit: str, reference: dict) -> dict:
    image = Image.open(io.BytesIO(data))  # lazy: header only
    w, h = image.size
    if w * h > MAX_PIXELS:
        raise ValueError(f"image is {w}×{h}px, limit is {MAX_PIXELS:,} pixels")
    image = image.convert("RGB")
    # Centre square (30% of the short side): where a pad or well is framed. Median rejects glare and edges.
    side = max(4, int(min(w, h) * 0.3))
    left, top = (w - side) // 2, (h - side) // 2
    crop = image.crop((left, top, left + side, top + side)).resize((48, 48))
    pixels = list(crop.get_flattened_data())
    rgb = [statistics.median(p[i] for p in pixels) for i in range(3)]

    subs = {s["id"]: s for s in reference["substances"]}
    result = identify(srgb8_to_lab(rgb), kit, reference["reactions"], subs)
    best = result["best"]
    label = best["name"] if result["reason"] != "no-match" else "No listed reaction"
    return {
        "label": label,
        "classification": result["verdict"],
        # Match strength, not a probability: 1 = exact reference colour, 0 = at the no-match limit.
        "confidence": round(max(0.0, 1 - result["deltaE"] / MATCH_MAX), 4),
        "mean_rgb": [int(round(c)) for c in rgb],
        "delta_e": result["deltaE"],
        "kit": kit,
        "candidates": result["candidates"],
        "notes": f"Uncalibrated centre sample, CIEDE2000 against {kit} reference colours. Image {w}×{h}px.",
    }
