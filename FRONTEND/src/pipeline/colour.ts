/**
 * sRGB <-> CIELAB (D65) and CIEDE2000. Exact twin of BACKEND/app/reference/colorimetry.py, which built the
 * reference data, so the sample and the references are compared with the same maths.
 */

export type RGB = [number, number, number]
export type Lab = [number, number, number]

const M: number[][] = [
  [0.4124564, 0.3575761, 0.1804375],
  [0.2126729, 0.7151522, 0.0721750],
  [0.0193339, 0.1191920, 0.9503041],
]
const WHITE = [0.95047, 1, 1.08883]
const EPS = 216 / 24389
const KAPPA = 24389 / 27

export function srgb8ToLinear(rgb: readonly number[]): RGB {
  return rgb.map(c => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
  }) as RGB
}

export function linearToSrgb8(lin: readonly number[]): RGB {
  return lin.map(v => {
    const x = Math.min(1, Math.max(0, v))
    const s = x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055
    return Math.round(s * 255)
  }) as RGB
}

export function linearToLab(lin: readonly number[]): Lab {
  const xyz = M.map(row => row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2])
  const f = (t: number) => (t > EPS ? Math.cbrt(t) : (KAPPA * t + 16) / 116)
  const [fx, fy, fz] = xyz.map((v, i) => f(v / WHITE[i]))
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}

export const srgb8ToLab = (rgb: readonly number[]) => linearToLab(srgb8ToLinear(rgb))

const M_INV: number[][] = [
  [3.2404542, -1.5371385, -0.4985314],
  [-0.9692660, 1.8760108, 0.0415560],
  [0.0556434, -0.2040259, 1.0572252],
]

/** Inverse of linearToLab; channels may fall outside [0, 1] for colours outside sRGB. */
export function labToLinear(lab: readonly number[]): RGB {
  const fy = (lab[0] + 16) / 116
  const finv = (t: number) => (t ** 3 > EPS ? t ** 3 : (116 * t - 16) / KAPPA)
  const xyz = [fy + lab[1] / 500, fy, fy - lab[2] / 200].map((f, i) => WHITE[i] * finv(f))
  return M_INV.map(row => row[0] * xyz[0] + row[1] * xyz[1] + row[2] * xyz[2]) as RGB
}

/**
 * The colour an sRGB camera can record for `lab`: negative linear channels (outside sRGB, e.g. deep cobalt blues)
 * are floored at 0 as a phone's JPEG encoder does. Channels above 1 are kept: exposure clips those, not gamut.
 * Twin of colorimetry.reachable_lab.
 */
export function reachableLab(lab: readonly number[]): Lab {
  const lin = labToLinear(lab)
  if (Math.min(...lin) >= 0) return [lab[0], lab[1], lab[2]]
  return linearToLab(lin.map(v => Math.max(0, v)))
}

const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

/** CIEDE2000 (Sharma, Wu & Dalal 2005), kL = kC = kH = 1. */
export function deltaE2000(x: readonly number[], y: readonly number[]): number {
  const [L1, a1, b1] = x, [L2, a2, b2] = y
  const cBar = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2
  const g = 0.5 * (1 - Math.sqrt(cBar ** 7 / (cBar ** 7 + 25 ** 7)))
  const a1p = (1 + g) * a1, a2p = (1 + g) * a2
  const c1p = Math.hypot(a1p, b1), c2p = Math.hypot(a2p, b2)
  const hue = (a: number, b: number) => (a === 0 && b === 0 ? 0 : (deg(Math.atan2(b, a)) + 360) % 360)
  const h1p = hue(a1p, b1), h2p = hue(a2p, b2)

  const dL = L2 - L1, dC = c2p - c1p
  let dh = 0
  if (c1p * c2p !== 0) {
    dh = h2p - h1p
    if (dh > 180) dh -= 360
    else if (dh < -180) dh += 360
  }
  const dH = 2 * Math.sqrt(c1p * c2p) * Math.sin(rad(dh / 2))

  const lBar = (L1 + L2) / 2, cBarP = (c1p + c2p) / 2
  let hBar: number
  if (c1p * c2p === 0) hBar = h1p + h2p
  else if (Math.abs(h1p - h2p) <= 180) hBar = (h1p + h2p) / 2
  else if (h1p + h2p < 360) hBar = (h1p + h2p + 360) / 2
  else hBar = (h1p + h2p - 360) / 2

  const t = 1 - 0.17 * Math.cos(rad(hBar - 30)) + 0.24 * Math.cos(rad(2 * hBar))
          + 0.32 * Math.cos(rad(3 * hBar + 6)) - 0.2 * Math.cos(rad(4 * hBar - 63))
  const dTheta = 30 * Math.exp(-(((hBar - 275) / 25) ** 2))
  const rC = 2 * Math.sqrt(cBarP ** 7 / (cBarP ** 7 + 25 ** 7))
  const sL = 1 + (0.015 * (lBar - 50) ** 2) / Math.sqrt(20 + (lBar - 50) ** 2)
  const sC = 1 + 0.045 * cBarP
  const sH = 1 + 0.015 * cBarP * t
  const rT = -Math.sin(rad(2 * dTheta)) * rC
  return Math.sqrt((dL / sL) ** 2 + (dC / sC) ** 2 + (dH / sH) ** 2 + rT * (dC / sC) * (dH / sH))
}

/** Closest ISCC-NBS colour name, so a measured colour can be described in words. */
export function nameColour(lab: Lab, names: { name: string; lab: number[] }[]): string {
  let best = names[0], bestD = Infinity
  for (const n of names) {
    const d = deltaE2000(lab, n.lab)
    if (d < bestD) { bestD = d; best = n }
  }
  return best ? best.name : ''
}
