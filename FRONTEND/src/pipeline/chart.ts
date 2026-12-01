import { leastSquares } from './linalg'
import { computeHomography, applyHomography, sampleBilinear, type Img } from './warp'
import { deltaE2000, linearToLab, srgb8ToLinear, type RGB } from './colour'
import type { Patch } from '../reference/types'
import type { Point } from '../db/db'

/**
 * Colour calibration against a 24-patch ColorChecker (X-Rite reference values).
 *
 * Taps: the OUTER corners of the patch grid: top-left of "dark skin", top-right of "bluish green",
 * bottom-right of "black", bottom-left of "white". The grid is split into 6 × 4 equal cells and only the central
 * 40% of each cell is sampled, so the small gaps between patches (which differ between chart editions) never matter.
 *
 * The correction maps camera linear RGB to reference linear sRGB. Two models are fitted and the one with the lower
 * leave-one-out error is kept:
 *   affine           3×4 matrix with offset (handles colour cast, exposure and lens flare)
 *   root-polynomial  [r g b √rg √gb √rb 1] per channel (Finlayson et al. 2015; exposure-invariant, bends gently)
 */

export type ModelKind = 'affine' | 'root-polynomial'

export interface ChartFit {
  model: ModelKind
  /** camera linear RGB -> corrected linear sRGB */
  apply: (lin: readonly number[]) => RGB
  /** CIEDE2000 between each reference patch and its corrected measurement (in-sample) */
  patchDeltas: number[]
  /** mean CIEDE2000 predicting each patch from a model fitted to the others: the honest calibration error */
  looError: number
  usedPatches: number
  clipped: number[]
  measuredRgb: RGB[]
}

const features: Record<ModelKind, (c: readonly number[]) => number[]> = {
  'affine': ([r, g, b]) => [r, g, b, 1],
  'root-polynomial': ([r, g, b]) => {
    const p = (x: number, y: number) => Math.sqrt(Math.max(0, x * y))
    return [r, g, b, p(r, g), p(g, b), p(r, b), 1]
  },
}

function fit(kind: ModelKind, xs: readonly number[][], ys: readonly number[][]) {
  const X = xs.map(features[kind])
  const coef = [0, 1, 2].map(ch => leastSquares(X, ys.map(y => y[ch]), 1e-7))
  return (c: readonly number[]): RGB => {
    const f = features[kind](c)
    return coef.map(w => w.reduce((s, wi, i) => s + wi * f[i], 0)) as RGB
  }
}

/** Median of each channel over a grid of points in the central part of every chart cell. */
export function sampleChart(img: Img, corners: Point[], rows: number, cols: number): RGB[] {
  const H = computeHomography(
    [{ x: 0, y: 0 }, { x: cols, y: 0 }, { x: cols, y: rows }, { x: 0, y: rows }],
    corners,
  ) // chart cell units -> image pixels
  const out: RGB[] = []
  const N = 9, half = 0.2 // 9×9 samples across the central 40% of the cell
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const rs: number[] = [], gs: number[] = [], bs: number[] = []
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          const u = col + 0.5 - half + (2 * half * i) / (N - 1)
          const v = row + 0.5 - half + (2 * half * j) / (N - 1)
          const p = applyHomography(H, { x: u, y: v })
          if (p.x < 0 || p.y < 0 || p.x > img.width - 1 || p.y > img.height - 1) continue
          const [r, g, b] = sampleBilinear(img, p.x, p.y)
          rs.push(r); gs.push(g); bs.push(b)
        }
      }
      if (rs.length < N) throw new Error('The colour chart runs off the photo. Retake with the whole chart in view.')
      out.push([median(rs), median(gs), median(bs)])
    }
  }
  return out
}

/**
 * Finds the chart from four rough taps. People tap the outer corners of the grid or the centres of the corner
 * patches, and a finger is never exact, so both readings are tried with small shifts and scale changes; the placement
 * whose fit predicts the 24 known patches best (lowest leave-one-out error) wins. A wrong placement samples gaps and
 * neighbouring patches, which no colour model can fit, so the error separates them clearly.
 */
export function locateChart(img: Img, taps: Point[], rows: number, cols: number, patches: Patch[]): { fit: ChartFit; corners: Point[] } {
  const readings = [
    [{ x: 0, y: 0 }, { x: cols, y: 0 }, { x: cols, y: rows }, { x: 0, y: rows }],                     // outer corners
    [{ x: 0.5, y: 0.5 }, { x: cols - 0.5, y: 0.5 }, { x: cols - 0.5, y: rows - 0.5 }, { x: 0.5, y: rows - 0.5 }], // patch centres
  ]
  let best: { fit: ChartFit; corners: Point[] } | null = null
  for (const tapped of readings) {
    const toImage = computeHomography(tapped, taps) // chart cell units -> image pixels, under this reading
    for (const scale of [0.96, 1, 1.04]) {
      for (const dy of [-0.2, 0, 0.2]) {
        for (const dx of [-0.2, 0, 0.2]) {
          const cell = (x: number, y: number) =>
            applyHomography(toImage, { x: cols / 2 + (x - cols / 2) * scale + dx, y: rows / 2 + (y - rows / 2) * scale + dy })
          const corners = [cell(0, 0), cell(cols, 0), cell(cols, rows), cell(0, rows)]
          let fit: ChartFit
          try { fit = fitChart(sampleChart(img, corners, rows, cols), patches) } catch { continue } // runs off the photo
          if (!best || fit.looError < best.fit.looError) best = { fit, corners }
        }
      }
    }
  }
  if (!best) throw new Error('The colour chart runs off the photo. Retake with the whole chart in view.')
  return best
}

export function fitChart(measuredSrgb: RGB[], patches: Patch[]): ChartFit {
  // A patch is clipped when the camera saturated (or crushed) it: its value says nothing about the light.
  const clipped = patches
    .map((p, i) => ({ p, m: measuredSrgb[i] }))
    .filter(({ m }) => Math.max(...m) >= 254 || Math.max(...m) <= 2)
    .map(({ p }) => p.index)
  let use = patches.map((p, i) => ({ p, i })).filter(({ p }) => !clipped.includes(p.index))
  if (use.length < 12) use = patches.map((p, i) => ({ p, i })) // badly exposed: fit everything, the error will show it

  const xs = use.map(({ i }) => srgb8ToLinear(measuredSrgb[i]))
  const ys = use.map(({ p }) => p.linear)
  const targetsLab = use.map(({ p }) => p.lab)

  const loo = (kind: ModelKind) => {
    let sum = 0
    for (let k = 0; k < xs.length; k++) {
      const model = fit(kind, xs.filter((_, i) => i !== k), ys.filter((_, i) => i !== k))
      sum += deltaE2000(linearToLab(model(xs[k])), targetsLab[k])
    }
    return sum / xs.length
  }

  const candidates = (['affine', 'root-polynomial'] as ModelKind[]).map(kind => ({ kind, err: loo(kind) }))
  const best = candidates.reduce((a, b) => (b.err < a.err ? b : a))
  const apply = fit(best.kind, xs, ys)

  return {
    model: best.kind,
    apply,
    patchDeltas: patches.map((p, i) => deltaE2000(linearToLab(apply(srgb8ToLinear(measuredSrgb[i]))), p.lab)),
    looError: best.err,
    usedPatches: use.length,
    clipped,
    measuredRgb: measuredSrgb,
  }
}

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
