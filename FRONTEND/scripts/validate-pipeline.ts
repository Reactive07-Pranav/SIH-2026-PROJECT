/**
 * Synthetic validation of the colour pipeline (the real code in src/pipeline, not a copy).
 *
 * For every reference reaction colour and several lighting conditions it renders a photo of the ColorChecker and a
 * pad of that colour through a simulated camera (illuminant cast, exposure, flare, channel crosstalk, unknown tone
 * curve, sensor noise, imprecise taps), runs the pipeline, and checks:
 *   - colour recovery: CIEDE2000 between the recovered pad colour and the true reference colour;
 *   - verdict stability: same verdict as identifying the exact reference colour;
 * and compares against reading the same photos WITHOUT the chart (what the old app effectively did).
 *
 * This measures robustness to lighting and camera, on synthetic images. It is not a field accuracy figure: real
 * reactions vary with concentration, timing and technique, which no synthetic test can reproduce.
 *
 *   npm run validate
 */
import data from '../src/reference/reference-data.json'
import type { ReferenceData } from '../src/reference/types'
import { runPipeline } from '../src/pipeline'
import { identify } from '../src/pipeline/identify'
import { deltaE2000, srgb8ToLab } from '../src/pipeline/colour'

const ref = data as unknown as ReferenceData

let seed = 20261201
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }
const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand())

interface Light { name: string; gain: number[]; exposure: number; flare: number; curve: number }
const LIGHTS: Light[] = [
  { name: 'daylight', gain: [1, 1, 1], exposure: 0.95, flare: 0.004, curve: 1 },
  { name: 'sodium street lamp', gain: [1.35, 1.0, 0.45], exposure: 0.8, flare: 0.01, curve: 0.92 },
  { name: 'cool white LED', gain: [0.82, 1.0, 1.25], exposure: 0.9, flare: 0.006, curve: 1.06 },
  { name: 'dim indoor', gain: [1.1, 1.0, 0.8], exposure: 0.42, flare: 0.012, curve: 0.95 },
  { name: 'overexposed phone flash', gain: [1.0, 0.98, 1.05], exposure: 1.18, flare: 0.02, curve: 1.1 },
]

const W = 900, H = 760
const CHART = { x: 80, y: 60, p: 110, g: 12 } // patch size, gap (px)
const PAD = { x: 450, y: 640, r: 40 }
const BG = [0.12, 0.11, 0.1]

function render(padLinear: number[], light: Light) {
  // Per-photo camera: crosstalk matrix close to identity.
  const X = [0, 1, 2].map(i => [0, 1, 2].map(j => (i === j ? 1 : 0) + (i === j ? 0 : (rand() - 0.5) * 0.12)))
  const cam = (lin: number[]) => {
    const lit = lin.map((v, i) => v * light.gain[i] * light.exposure)
    return [0, 1, 2].map(i => {
      const v = X[i][0] * lit[0] + X[i][1] * lit[1] + X[i][2] * lit[2] + light.flare
      const t = Math.pow(Math.min(1, Math.max(0, v)), light.curve)                    // unknown tone curve
      const s = t <= 0.0031308 ? t * 12.92 : 1.055 * Math.pow(t, 1 / 2.4) - 0.055
      return s * 255
    })
  }
  const img = { width: W, height: H, data: new Uint8ClampedArray(W * H * 4) }
  const bg = cam(BG), pad = cam(padLinear)
  const patchCol = ref.chart.patches.map(p => cam(p.linear))
  const { x: cx, y: cy, p, g } = CHART
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c = bg
      const gx = x - cx, gy = y - cy
      const col = Math.floor(gx / (p + g)), row = Math.floor(gy / (p + g))
      if (gx >= 0 && gy >= 0 && col < 6 && row < 4 && gx - col * (p + g) < p && gy - row * (p + g) < p) c = patchCol[row * 6 + col]
      else if ((x - PAD.x) ** 2 + (y - PAD.y) ** 2 <= PAD.r ** 2) c = pad
      const i = (y * W + x) * 4
      img.data[i] = c[0] + gauss() * 2; img.data[i + 1] = c[1] + gauss() * 2; img.data[i + 2] = c[2] + gauss() * 2; img.data[i + 3] = 255
    }
  }
  const gw = 6 * p + 5 * g, gh = 4 * p + 3 * g
  const jitter = () => (rand() - 0.5) * 0.01 * gw // taps up to ±0.5% of the chart width off
  const taps = [
    { x: cx + jitter(), y: cy + jitter() }, { x: cx + gw + jitter(), y: cy + jitter() },
    { x: cx + gw + jitter(), y: cy + gh + jitter() }, { x: cx + jitter(), y: cy + gh + jitter() },
    { x: PAD.x + jitter(), y: PAD.y + jitter() },
  ]
  return { img, taps }
}

const srgbToLinear = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
// The pad's true colour in linear sRGB, recovered from the reference sRGB (in-gamut by construction of the data).
const linearOf = (srgb: number[]) => srgb.map(srgbToLinear)

const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))] }

const perLight = new Map<string, { cal: number[]; raw: number[]; calSame: number; rawSame: number; calFlip: number; rawFlip: number; n: number; loo: number[] }>()
for (const light of LIGHTS) perLight.set(light.name, { cal: [], raw: [], calSame: 0, rawSame: 0, calFlip: 0, rawFlip: 0, n: 0, loo: [] })

const t0 = Date.now()
for (const r of ref.reactions) {
  const truthLab = srgb8ToLab(r.srgb)
  const expected = identify(truthLab, r.kit, ref).verdict
  for (const light of LIGHTS) {
    const { img, taps } = render(linearOf(r.srgb), light)
    const cal = runPipeline(img, taps, r.kit, ref)
    const raw = runPipeline(img, [taps[4]], r.kit, ref)
    const s = perLight.get(light.name)!
    s.n++
    s.cal.push(deltaE2000(srgb8ToLab(cal.correctedRgb), truthLab))
    s.raw.push(deltaE2000(srgb8ToLab(raw.correctedRgb), truthLab))
    s.loo.push(cal.calibration!.error)
    if (cal.classification === expected) s.calSame++
    if (raw.classification === expected) s.rawSame++
    const flip = (v: string) => v !== 'inconclusive' && expected !== 'inconclusive' && v !== expected
    if (flip(cal.classification)) s.calFlip++
    if (flip(raw.classification)) s.rawFlip++
  }
}

const pct = (a: number, n: number) => `${((100 * a) / n).toFixed(1)}%`
console.log(`Reference data ${ref.version}: ${ref.reactions.length} reaction colours x ${LIGHTS.length} lighting conditions (${((Date.now() - t0) / 1000).toFixed(1)} s)\n`)
console.log('lighting                  | chart fit | pad colour error dE00 (median / p90) | same verdict as exact colour | wrong-way verdicts')
console.log('                          | LOO dE00  |   calibrated   |   uncalibrated    |  calibrated | uncalibrated  | calibrated | uncalib.')
const all = { cal: [] as number[], raw: [] as number[], calSame: 0, rawSame: 0, calFlip: 0, rawFlip: 0, n: 0 }
for (const [name, s] of perLight) {
  console.log(`${name.padEnd(25)} | ${q(s.loo, 0.5).toFixed(2).padStart(9)} | ${q(s.cal, 0.5).toFixed(1).padStart(5)} / ${q(s.cal, 0.9).toFixed(1).padEnd(6)} | ${q(s.raw, 0.5).toFixed(1).padStart(6)} / ${q(s.raw, 0.9).toFixed(1).padEnd(8)} | ${pct(s.calSame, s.n).padStart(11)} | ${pct(s.rawSame, s.n).padStart(12)}  | ${String(s.calFlip).padStart(10)} | ${s.rawFlip}`)
  all.cal.push(...s.cal); all.raw.push(...s.raw); all.calSame += s.calSame; all.rawSame += s.rawSame
  all.calFlip += s.calFlip; all.rawFlip += s.rawFlip; all.n += s.n
}
console.log(`${'ALL'.padEnd(25)} | ${''.padStart(9)} | ${q(all.cal, 0.5).toFixed(1).padStart(5)} / ${q(all.cal, 0.9).toFixed(1).padEnd(6)} | ${q(all.raw, 0.5).toFixed(1).padStart(6)} / ${q(all.raw, 0.9).toFixed(1).padEnd(8)} | ${pct(all.calSame, all.n).padStart(11)} | ${pct(all.rawSame, all.n).padStart(12)}  | ${String(all.calFlip).padStart(10)} | ${all.rawFlip}`)
if (all.calFlip > 0) { console.error(`\nFAIL: ${all.calFlip} calibrated verdicts went the wrong way (drug <-> not a drug).`); process.exit(1) }
