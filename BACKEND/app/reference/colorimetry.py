"""sRGB <-> CIELAB (D65) and CIEDE2000, in plain Python.

Mirrors FRONTEND/src/pipeline/colour.ts exactly: the reference data is built with these functions, and the app measures
samples with the TypeScript twin, so both sides of every comparison use the same maths.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

# IEC 61966-2-1 sRGB primaries, D65.
_RGB_TO_XYZ = (
    (0.4124564, 0.3575761, 0.1804375),
    (0.2126729, 0.7151522, 0.0721750),
    (0.0193339, 0.1191920, 0.9503041),
)
_WHITE_D65 = (0.95047, 1.0, 1.08883)
_EPS = 216 / 24389
_KAPPA = 24389 / 27


def srgb8_to_linear(rgb: Sequence[float]) -> list[float]:
    def lin(c: float) -> float:
        s = c / 255
        return s / 12.92 if s <= 0.04045 else ((s + 0.055) / 1.055) ** 2.4
    return [lin(float(c)) for c in rgb]


def linear_to_srgb8(lin: Sequence[float]) -> list[int]:
    def enc(v: float) -> int:
        v = min(1.0, max(0.0, float(v)))
        s = v * 12.92 if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055
        return int(round(s * 255))
    return [enc(v) for v in lin]


def linear_to_lab(lin: Sequence[float]) -> list[float]:
    r, g, b = (float(v) for v in lin)
    xyz = [m[0] * r + m[1] * g + m[2] * b for m in _RGB_TO_XYZ]

    def f(t: float) -> float:
        return math.copysign(abs(t) ** (1 / 3), t) if t > _EPS else (_KAPPA * t + 16) / 116

    fx, fy, fz = (f(v / w) for v, w in zip(xyz, _WHITE_D65))
    return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]


def srgb8_to_lab(rgb: Sequence[float]) -> list[float]:
    return linear_to_lab(srgb8_to_linear(rgb))


_XYZ_TO_RGB = (
    (3.2404542, -1.5371385, -0.4985314),
    (-0.9692660, 1.8760108, 0.0415560),
    (0.0556434, -0.2040259, 1.0572252),
)


def lab_to_linear(lab: Sequence[float]) -> list[float]:
    """Inverse of linear_to_lab; channels may fall outside [0, 1] for colours outside sRGB."""
    L, a, b = (float(v) for v in lab)
    fy = (L + 16) / 116

    def finv(t: float) -> float:
        return t ** 3 if t ** 3 > _EPS else (116 * t - 16) / _KAPPA

    xyz = [w * finv(f) for f, w in zip((fy + a / 500, fy, fy - b / 200), _WHITE_D65)]
    return [m[0] * xyz[0] + m[1] * xyz[1] + m[2] * xyz[2] for m in _XYZ_TO_RGB]


def reachable_lab(lab: Sequence[float]) -> list[float]:
    """The colour an sRGB camera can record for `lab`.

    Some reagent colours (deep cobalt blues, Mecke greens) lie outside sRGB: a linear channel is negative. A phone's
    JPEG encoder floors that channel at 0, so even a perfect photo reads up to ~6 ΔE00 away from the source colour.
    Matching against this floored colour removes that bias. Channels above 1 are kept: exposure, not gamut, clips
    those, and the chart correction scales them back.
    """
    lin = lab_to_linear(lab)
    if min(lin) >= 0:
        return [float(v) for v in lab]
    return linear_to_lab([max(0.0, v) for v in lin])


def delta_e_2000(lab1: Sequence[float], lab2: Sequence[float]) -> float:
    """CIEDE2000 (Sharma, Wu & Dalal 2005), kL = kC = kH = 1."""
    L1, a1, b1 = (float(v) for v in lab1)
    L2, a2, b2 = (float(v) for v in lab2)
    c_bar = (math.hypot(a1, b1) + math.hypot(a2, b2)) / 2
    g = 0.5 * (1 - math.sqrt(c_bar ** 7 / (c_bar ** 7 + 25 ** 7)))
    a1p, a2p = (1 + g) * a1, (1 + g) * a2
    c1p, c2p = math.hypot(a1p, b1), math.hypot(a2p, b2)
    h1p = math.degrees(math.atan2(b1, a1p)) % 360 if (a1p or b1) else 0.0
    h2p = math.degrees(math.atan2(b2, a2p)) % 360 if (a2p or b2) else 0.0

    dl = L2 - L1
    dc = c2p - c1p
    if c1p * c2p == 0:
        dh = 0.0
    else:
        dh = h2p - h1p
        if dh > 180:
            dh -= 360
        elif dh < -180:
            dh += 360
    d_h = 2 * math.sqrt(c1p * c2p) * math.sin(math.radians(dh / 2))

    l_bar = (L1 + L2) / 2
    c_bar_p = (c1p + c2p) / 2
    if c1p * c2p == 0:
        h_bar = h1p + h2p
    elif abs(h1p - h2p) <= 180:
        h_bar = (h1p + h2p) / 2
    elif h1p + h2p < 360:
        h_bar = (h1p + h2p + 360) / 2
    else:
        h_bar = (h1p + h2p - 360) / 2

    t = (1 - 0.17 * math.cos(math.radians(h_bar - 30)) + 0.24 * math.cos(math.radians(2 * h_bar))
         + 0.32 * math.cos(math.radians(3 * h_bar + 6)) - 0.20 * math.cos(math.radians(4 * h_bar - 63)))
    d_theta = 30 * math.exp(-(((h_bar - 275) / 25) ** 2))
    r_c = 2 * math.sqrt(c_bar_p ** 7 / (c_bar_p ** 7 + 25 ** 7))
    s_l = 1 + 0.015 * (l_bar - 50) ** 2 / math.sqrt(20 + (l_bar - 50) ** 2)
    s_c = 1 + 0.045 * c_bar_p
    s_h = 1 + 0.015 * c_bar_p * t
    r_t = -math.sin(math.radians(2 * d_theta)) * r_c
    return math.sqrt((dl / s_l) ** 2 + (dc / s_c) ** 2 + (d_h / s_h) ** 2 + r_t * (dc / s_c) * (d_h / s_h))
