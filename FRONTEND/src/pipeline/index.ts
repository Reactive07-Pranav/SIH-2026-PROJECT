import type { Point } from '../db/db'
import type { ReferenceData } from '../reference/types'
import type { Classification } from '../config'
import { fitChart, median, sampleChart, type ModelKind } from './chart'
import { linearToLab, linearToSrgb8, nameColour, srgb8ToLab, srgb8ToLinear, type RGB } from './colour'
import { identify, type Identification } from './identify'
import { sampleBilinear, type Img } from './warp'

/** Above this mean chart error (CIEDE2000) the photo's colours cannot be trusted: the verdict is held at inconclusive. */
export const CALIBRATION_LIMIT = 8

export interface PipelineOutcome {
  classification: Classification
  kit: string
  identification: Identification
  correctedRgb: RGB
  rawPadRgb: RGB
  colourName: string
  calibrated: boolean
  calibration?: { model: ModelKind; error: number; usedPatches: number; clipped: number[]; patchDeltas: number[] }
  calibrationPoor: boolean
  deltaE: number
  referenceVersion: string
}

/**
 * taps: [chart TL, TR, BR, BL, pad centre] (5 taps). Without the chart taps the pad is read uncorrected and the
 * result is flagged as uncalibrated (reference only).
 */
export function runPipeline(img: Img, taps: Point[] | null, kit: string, ref: ReferenceData): PipelineOutcome {
  const chartTaps = taps && taps.length === 5 ? taps.slice(0, 4) : null
  const padCentre = taps && taps.length >= 1 ? taps[taps.length - 1] : { x: img.width / 2, y: img.height / 2 }

  const rawPadRgb = samplePad(img, padCentre)
  let corrected = srgb8ToLinear(rawPadRgb)
  let calibration: PipelineOutcome['calibration']

  if (chartTaps) {
    const { rows, cols, patches } = ref.chart
    const fit = fitChart(sampleChart(img, chartTaps, rows, cols), patches)
    corrected = fit.apply(corrected)
    calibration = { model: fit.model, error: round2(fit.looError), usedPatches: fit.usedPatches, clipped: fit.clipped,
                    patchDeltas: fit.patchDeltas.map(round2) }
  }

  const lab = linearToLab(corrected)
  const error = calibration?.error ?? 0
  const identification = identify(lab, kit, ref, error)
  const calibrationPoor = !calibration || error > CALIBRATION_LIMIT
  const classification: Classification = calibrationPoor && calibration ? 'inconclusive' : identification.verdict
  const correctedRgb = linearToSrgb8(corrected)

  return {
    classification,
    kit,
    identification,
    correctedRgb,
    rawPadRgb: rawPadRgb.map(Math.round) as RGB,
    colourName: nameColour(srgb8ToLab(correctedRgb), ref.iscc),
    calibrated: Boolean(calibration),
    calibration,
    calibrationPoor,
    deltaE: identification.deltaE,
    referenceVersion: ref.version,
  }
}

/** Median colour of a disc around the pad tap (radius 1.2% of the short side): rejects glare specks and edges. */
function samplePad(img: Img, c: Point): RGB {
  const r = Math.max(4, Math.round(Math.min(img.width, img.height) * 0.012))
  const rs: number[] = [], gs: number[] = [], bs: number[] = []
  for (let y = c.y - r; y <= c.y + r; y += Math.max(1, r / 8)) {
    for (let x = c.x - r; x <= c.x + r; x += Math.max(1, r / 8)) {
      if ((x - c.x) ** 2 + (y - c.y) ** 2 > r * r) continue
      if (x < 0 || y < 0 || x > img.width - 1 || y > img.height - 1) continue
      const [rr, gg, bb] = sampleBilinear(img, x, y)
      rs.push(rr); gs.push(gg); bs.push(bb)
    }
  }
  if (!rs.length) throw new Error('The pad tap is outside the photo. Retake.')
  return [median(rs), median(gs), median(bs)]
}

const round2 = (v: number) => Math.round(v * 100) / 100
