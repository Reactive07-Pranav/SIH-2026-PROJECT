import { useRef } from 'react'
import { gauss, rng, useScene, type Renderer } from './engine'

/*
 * Night orbit over the Indian subcontinent: the Earth's limb in a thin blue-violet airglow,
 * city lights built from real coordinates, and soft pings where records come in.
 * Orthographic view from a sub-point well south of India, so the land sits foreshortened
 * near the horizon the way it does in orbital night photography.
 */

type City = readonly [lat: number, lon: number, weight: number]

// Approximate metro centres. Weight ≈ metro population in millions; it drives light density and glow.
const CITY = {
  delhi: [28.61, 77.21, 32], mumbai: [19.08, 72.88, 21], kolkata: [22.57, 88.36, 15], bengaluru: [12.97, 77.59, 13],
  chennai: [13.08, 80.27, 11], hyderabad: [17.39, 78.49, 10], ahmedabad: [23.02, 72.57, 8], pune: [18.52, 73.86, 7],
  surat: [21.17, 72.83, 7], lucknow: [26.85, 80.95, 4], jaipur: [26.91, 75.79, 4], kanpur: [26.45, 80.33, 3.2],
  nagpur: [21.15, 79.09, 3], indore: [22.72, 75.86, 3], patna: [25.59, 85.14, 2.5], bhopal: [23.26, 77.41, 2.4],
  vadodara: [22.31, 73.18, 2.2], chandigarh: [30.73, 76.78, 1.2], amritsar: [31.63, 74.87, 1.3], ludhiana: [30.9, 75.85, 1.8],
  agra: [27.18, 78.01, 1.8], varanasi: [25.32, 82.97, 1.5], prayagraj: [25.44, 81.85, 1.5], ajmer: [26.45, 74.64, 0.6],
  udaipur: [24.59, 73.71, 0.6], jodhpur: [26.24, 73.02, 1.2], kochi: [9.93, 76.27, 2.2], tvm: [8.52, 76.94, 1.7],
  kozhikode: [11.26, 75.78, 2], thrissur: [10.53, 76.21, 1.9], coimbatore: [11.02, 76.96, 2.2], madurai: [9.93, 78.12, 1.6],
  tiruchi: [10.79, 78.7, 1], salem: [11.66, 78.15, 0.9], mysuru: [12.3, 76.64, 1], mangaluru: [12.91, 74.86, 0.7],
  hubballi: [15.36, 75.12, 1], goa: [15.3, 74.12, 0.5], vijayawada: [16.51, 80.65, 1.5], vizag: [17.69, 83.22, 2],
  bhubaneswar: [20.3, 85.82, 1.2], ranchi: [23.34, 85.31, 1.2], jamshedpur: [22.8, 86.2, 1.3], asansol: [23.69, 86.95, 1.1],
  guwahati: [26.14, 91.74, 1], nashik: [19.99, 73.79, 1.6], aurangabad: [19.88, 75.34, 1.2], kolhapur: [16.7, 74.24, 0.6],
  solapur: [17.66, 75.91, 0.9], raipur: [21.25, 81.63, 1.1], jabalpur: [23.18, 79.95, 1.3], gwalior: [26.22, 78.18, 1.1],
  meerut: [28.98, 77.71, 1.3], aligarh: [27.88, 78.08, 0.9], bareilly: [28.36, 79.43, 0.9], haridwar: [29.95, 78.16, 0.5],
  dehradun: [30.32, 78.03, 0.7], jammu: [32.73, 74.86, 0.7], srinagar: [34.08, 74.8, 1.2], gaya: [24.79, 85, 0.5],
  gorakhpur: [26.76, 83.37, 0.7], kota: [25.18, 75.83, 1], bikaner: [28.02, 73.31, 0.6], rajkot: [22.3, 70.8, 1.4],
  bhavnagar: [21.76, 72.15, 0.6], jamnagar: [22.47, 70.06, 0.5], nellore: [14.44, 79.99, 0.5], kurnool: [15.83, 78.04, 0.5],
  warangal: [17.97, 79.59, 0.7], shillong: [25.57, 91.88, 0.3], agartala: [23.83, 91.28, 0.5], imphal: [24.82, 93.94, 0.4],
  puducherry: [11.94, 79.81, 0.3], siliguri: [26.73, 88.4, 0.6],
  // Neighbours, so the subcontinent reads as one shape.
  karachi: [24.86, 67.01, 16], lahore: [31.55, 74.34, 13], islamabad: [33.68, 73.05, 2.5], faisalabad: [31.42, 73.08, 3.5],
  multan: [30.2, 71.47, 2], hyderabadpk: [25.4, 68.36, 1.7], peshawar: [34.01, 71.58, 2], quetta: [30.18, 66.99, 1],
  gujranwala: [32.16, 74.19, 2], kabul: [34.53, 69.17, 4], dhaka: [23.81, 90.41, 21], chittagong: [22.36, 91.78, 5],
  khulna: [22.85, 89.54, 1], rajshahi: [24.37, 88.6, 0.8], kathmandu: [27.72, 85.32, 1.5], colombo: [6.93, 79.86, 2.2],
  kandy: [7.29, 80.63, 0.3], yangon: [16.87, 96.2, 5], mandalay: [21.95, 96.08, 1.5], dubai: [25.2, 55.27, 3.5],
  abudhabi: [24.45, 54.38, 1.5], muscat: [23.59, 58.41, 1.4], doha: [25.29, 51.53, 2],
} satisfies Record<string, City>

type CityKey = keyof typeof CITY

// Highway corridors, drawn as faint strings of light between cities.
const ROADS: CityKey[][] = [
  ['delhi', 'jaipur', 'ajmer', 'udaipur', 'ahmedabad', 'vadodara', 'surat', 'mumbai', 'pune', 'kolhapur', 'hubballi', 'bengaluru', 'chennai'],
  ['chennai', 'nellore', 'vijayawada', 'vizag', 'bhubaneswar', 'kolkata'],
  ['kolkata', 'asansol', 'gaya', 'varanasi', 'prayagraj', 'kanpur', 'agra', 'delhi'],
  ['delhi', 'agra', 'gwalior', 'bhopal', 'nagpur', 'hyderabad', 'kurnool', 'bengaluru', 'salem', 'madurai'],
  ['ahmedabad', 'indore', 'bhopal', 'jabalpur', 'raipur', 'ranchi', 'jamshedpur', 'kolkata'],
  ['mangaluru', 'kozhikode', 'thrissur', 'kochi', 'tvm'], ['bengaluru', 'mysuru'], ['coimbatore', 'thrissur'],
  ['salem', 'coimbatore'], ['madurai', 'tiruchi', 'chennai'], ['chennai', 'puducherry'],
  ['delhi', 'chandigarh', 'ludhiana', 'amritsar', 'lahore', 'gujranwala', 'islamabad', 'peshawar', 'kabul'],
  ['lahore', 'faisalabad', 'multan', 'hyderabadpk', 'karachi'], ['quetta', 'multan'],
  ['delhi', 'meerut', 'dehradun'], ['meerut', 'haridwar'], ['delhi', 'aligarh', 'bareilly', 'lucknow', 'gorakhpur'],
  ['kanpur', 'lucknow'], ['patna', 'varanasi'], ['patna', 'siliguri', 'guwahati', 'shillong'], ['patna', 'gaya'],
  ['kolkata', 'dhaka', 'chittagong'], ['dhaka', 'rajshahi'], ['kolkata', 'khulna'], ['ranchi', 'asansol'],
  ['mumbai', 'nashik', 'aurangabad', 'nagpur'], ['pune', 'solapur', 'hyderabad', 'warangal', 'raipur'],
  ['jaipur', 'kota', 'indore'], ['jodhpur', 'jaipur'], ['jodhpur', 'bikaner'], ['rajkot', 'ahmedabad'],
  ['rajkot', 'jamnagar'], ['bhavnagar', 'ahmedabad'], ['jammu', 'srinagar'], ['amritsar', 'jammu'],
  ['colombo', 'kandy'], ['yangon', 'mandalay'], ['dubai', 'abudhabi'],
]

// Densely lit plains: [lat, lon, σlat, σlon, count].
const PLAINS: [number, number, number, number, number][] = [
  [29.6, 76.4, 1.1, 1.5, 320], [27.5, 79.5, 1.1, 2.1, 460], [26.2, 83.1, 0.9, 1.9, 420], [25.6, 86.4, 0.8, 1.5, 320],
  [23.6, 88.1, 0.9, 0.8, 260], [23.8, 90.3, 1.0, 0.8, 360], [31.1, 73.6, 1.2, 1.4, 360], [10.4, 76.4, 1.4, 0.45, 260],
  [11.0, 78.8, 1.2, 0.9, 260], [16.5, 80.6, 1.1, 1.2, 200], [17.6, 78.8, 1.3, 1.2, 160], [21.6, 73.0, 1.2, 0.9, 220],
  [19.4, 74.8, 1.4, 1.3, 220], [25.2, 68.6, 1.3, 0.5, 130], [7.3, 80.2, 0.6, 0.4, 100], [22.8, 76.6, 1.6, 2.4, 170],
  [12.8, 77.0, 1.2, 1.0, 160], [20.6, 85.6, 0.9, 0.9, 110], [26.4, 74.6, 1.5, 1.8, 120],
]

const PINGS: CityKey[] = ['delhi', 'mumbai', 'bengaluru', 'kolkata', 'hyderabad', 'jaipur', 'lucknow', 'kochi', 'patna', 'ahmedabad', 'chennai', 'bhopal']

const D2R = Math.PI / 180
const TAU = Math.PI * 2
const ALPHA = [0.22, 0.32, 0.44, 0.58, 0.76, 0.96]
const SIZE = [1, 1, 1.15, 1.35, 1.6, 1.9]

interface Bucket { style: string; size: number; xyz: Float32Array }
interface Glow { xyz: [number, number, number]; size: number; alpha: number }
interface Lights { buckets: Bucket[]; glows: Glow[]; pings: [number, number, number][]; stars: Float32Array }

function unit(lat: number, lon: number): [number, number, number] {
  const la = lat * D2R, lo = lon * D2R, c = Math.cos(la)
  return [c * Math.cos(lo), c * Math.sin(lo), Math.sin(la)]
}

let cache: Lights | null = null

function buildLights(): Lights {
  if (cache) return cache
  const r = rng(2026)
  const raw: number[][] = Array.from({ length: ALPHA.length * 2 }, () => [])
  const add = (lat: number, lon: number, b: number) => {
    const level = Math.max(0, Math.min(ALPHA.length - 1, Math.floor(b * ALPHA.length)))
    const cool = r() < 0.16 ? 1 : 0
    raw[level * 2 + cool].push(...unit(lat, lon))
  }

  for (const [lat, lon, wt] of Object.values(CITY)) {
    const sq = Math.sqrt(wt)
    const n = Math.round(24 + 62 * sq)
    const sigma = 0.08 + 0.1 * sq
    const cosLat = Math.cos(lat * D2R)
    for (let i = 0; i < n; i++) {
      const dy = gauss(r) * sigma, dx = gauss(r) * sigma
      const d2 = (dx * dx + dy * dy) / (sigma * sigma)
      add(lat + dy, lon + dx / cosLat, 0.08 + (0.5 + 0.5 * r()) * Math.exp(-d2 * 0.35) * (0.5 + 0.5 * Math.min(1, wt / 8)))
    }
  }

  for (const chain of ROADS) {
    for (let k = 0; k < chain.length - 1; k++) {
      const [la1, lo1] = CITY[chain[k]], [la2, lo2] = CITY[chain[k + 1]]
      const dist = Math.hypot(la2 - la1, (lo2 - lo1) * Math.cos(((la1 + la2) / 2) * D2R))
      const n = Math.max(2, Math.round(dist * 11))
      for (let i = 1; i < n; i++) {
        const f = i / n
        const lat = la1 + (la2 - la1) * f + gauss(r) * 0.05, lon = lo1 + (lo2 - lo1) * f + gauss(r) * 0.05
        add(lat, lon, 0.1 + 0.32 * r())
        if (r() < 0.06) for (let j = 0; j < 9; j++) add(lat + gauss(r) * 0.06, lon + gauss(r) * 0.06, 0.25 + 0.4 * r())
      }
    }
  }

  for (const [lat, lon, sLat, sLon, n] of PLAINS) {
    for (let i = 0; i < n * 2.2; i++) add(lat + gauss(r) * sLat, lon + gauss(r) * sLon, 0.03 + 0.42 * r() * r())
  }

  const buckets: Bucket[] = raw.map((xyz, i) => {
    const level = i >> 1, cool = i & 1
    const a = ALPHA[level] * (cool ? 0.8 : 1)
    return {
      style: cool ? `rgba(206,222,255,${a})` : `rgba(255,172,84,${a})`,
      size: SIZE[level],
      xyz: new Float32Array(xyz),
    }
  }).filter(b => b.xyz.length)

  const glows: Glow[] = Object.values(CITY).filter(c => c[2] >= 1).map(([lat, lon, wt]) => ({
    xyz: unit(lat, lon), size: 9 + 8.5 * Math.sqrt(wt), alpha: Math.min(1, 0.28 + wt / 22),
  }))

  const stars = new Float32Array(300 * 5)
  for (let i = 0; i < 300; i++) {
    stars.set([r(), r() * 0.85, 0.5 + r() * 0.9, 0.15 + r() * 0.6, 0.3 + r() * 1.4], i * 5)
  }

  cache = { buckets, glows, pings: PINGS.map(k => unit(CITY[k][0], CITY[k][1])), stars }
  return cache
}

/** Positive, negative, inconclusive: the same values as --pos, --neg, --inc in styles.css. */
const RESULT_COLOURS = ['#ff4f64', '#2fe58c', '#ffa329']

function makeSprite(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255,214,150,0.98)')
  grad.addColorStop(0.16, 'rgba(255,150,60,0.5)')
  grad.addColorStop(0.48, 'rgba(255,100,40,0.13)')
  grad.addColorStop(1, 'rgba(255,80,30,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  return c
}

export function createOrbit(canvas: HTMLCanvasElement): Renderer | null {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null
  const L = buildLights()
  const sprite = makeSprite()

  // The ~18 000 city lights are the expensive part, and the camera barely moves (a slow drift plus pointer parallax).
  // So the lit surface is drawn into an off-screen layer, redrawn only when the camera has turned more than half a
  // degree or every half second; in between, each frame copies it, shifted by how far the view has moved.
  const layer = document.createElement('canvas')
  const lctx = layer.getContext('2d')
  const ANCHOR = unit(23, 80)   // middle of the lit region: the shift is measured here
  let cached: { lat: number; lon: number; t: number; w: number; h: number; dpr: number; ax: number; ay: number } | null = null

  const camera = (lat0: number, lon0: number, cx: number, cy: number, R: number) => {
    const sLa = Math.sin(lat0), cLa = Math.cos(lat0), sLo = Math.sin(lon0), cLo = Math.cos(lon0)
    const f0 = cLa * cLo, f1 = cLa * sLo, f2 = sLa
    const e0 = -sLo, e1 = cLo
    const n0 = -sLa * cLo, n1 = -sLa * sLo, n2 = cLa
    const proj = (p: readonly number[]) => ({
      X: cx + R * (p[0] * e0 + p[1] * e1),
      Y: cy - R * (p[0] * n0 + p[1] * n1 + p[2] * n2),
      Z: p[0] * f0 + p[1] * f1 + p[2] * f2,
    })
    return { f0, f1, f2, e0, e1, n0, n1, n2, proj }
  }

  /** Graticule, city lights and city glows for one camera, on a transparent layer. */
  function drawSurface(g: CanvasRenderingContext2D, cam: ReturnType<typeof camera>, cx: number, cy: number, R: number, w: number, h: number) {
    const { f0, f1, f2, e0, e1, n0, n1, n2, proj } = cam
    g.globalCompositeOperation = 'source-over'
    g.strokeStyle = 'rgba(240,240,250,0.05)'
    g.lineWidth = 0.8
    const line = (pts: [number, number][]) => {
      g.beginPath()
      let pen = false
      for (const [la, lo] of pts) {
        const p = proj(unit(la, lo))
        if (p.Z < 0.01) { pen = false; continue }
        if (pen) g.lineTo(p.X, p.Y); else { g.moveTo(p.X, p.Y); pen = true }
      }
      g.stroke()
    }
    for (let la = -10; la <= 50; la += 10) line(Array.from({ length: 41 }, (_, i) => [la, 40 + i * 2] as [number, number]))
    for (let lo = 50; lo <= 110; lo += 10) line(Array.from({ length: 41 }, (_, i) => [-30 + i * 2, lo] as [number, number]))

    // City lights: one path per brightness bucket and a single fill, not thousands of fillRect calls.
    g.globalCompositeOperation = 'lighter'
    for (const b of L.buckets) {
      const s = b.size, hs = s / 2, a = b.xyz
      const path = new Path2D()
      for (let i = 0; i < a.length; i += 3) {
        const x = a[i], y = a[i + 1], z = a[i + 2]
        if (x * f0 + y * f1 + z * f2 < 0.02) continue
        const X = cx + R * (x * e0 + y * e1)
        const Y = cy - R * (x * n0 + y * n1 + z * n2)
        if (X < -40 || X > w + 40 || Y < -40 || Y > h + 40) continue
        path.rect(X - hs, Y - hs, s, s)
      }
      g.fillStyle = b.style
      g.fill(path)
    }
    const k = R / 1000
    for (const gl of L.glows) {
      const p = proj(gl.xyz)
      if (p.Z < 0.05) continue
      const s = gl.size * k
      g.globalAlpha = gl.alpha
      g.drawImage(sprite, p.X - s, p.Y - s * p.Z, s * 2, s * 2 * p.Z)
    }
    g.globalAlpha = 1
    g.globalCompositeOperation = 'source-over'
  }

  return {
    draw({ t, w, h, dpr, pointer, taps }) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.globalAlpha = 1
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, w, h)

      const wide = w > h * 1.15
      const R = h * 1.5
      const cx = w * (wide ? 0.66 : 0.5)
      const cy = h * 0.17 + R
      // The camera leans toward the pointer (or a dragging finger): a few degrees of parallax.
      const lean = 0.35 + 0.65 * pointer.over
      const lat0 = (-20 + 1.4 * Math.sin(t * 0.021) - 3.2 * lean * (pointer.y / h - 0.5)) * D2R
      const lon0 = (80.5 + 5 * Math.sin(t * 0.013) + 8 * lean * (pointer.x / w - 0.5)) * D2R
      const cam = camera(lat0, lon0, cx, cy, R)
      const { proj } = cam

      // Stars, only above the horizon, drifting a little against the camera pan.
      const drift = (lon0 / D2R - 80.5) * -2.5
      const R2 = (R * 1.03) ** 2
      ctx.fillStyle = '#f0f0fa'
      for (let i = 0; i < L.stars.length; i += 5) {
        const x = ((L.stars[i] * w + drift) % w + w) % w, y = L.stars[i + 1] * h
        if ((x - cx) ** 2 + (y - cy) ** 2 < R2) continue
        ctx.globalAlpha = L.stars[i + 3] * (0.65 + 0.35 * Math.sin(t * L.stars[i + 4] + i))
        const s = L.stars[i + 2]
        ctx.fillRect(x, y, s, s)
      }
      ctx.globalAlpha = 1

      // Night side of the planet.
      const disk = ctx.createRadialGradient(cx, cy, R * 0.55, cx, cy, R)
      disk.addColorStop(0, '#010103')
      disk.addColorStop(0.9, '#03050b')
      disk.addColorStop(1, '#0a0f22')
      ctx.fillStyle = disk
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill()

      // Graticule, city lights and glows: from the cached layer, redrawn when stale.
      const stale = !lctx || !cached || cached.w !== w || cached.h !== h || cached.dpr !== dpr || t < cached.t ||
        t - cached.t > 0.5 || Math.abs(lat0 - cached.lat) > 0.5 * D2R || Math.abs(lon0 - cached.lon) > 0.5 * D2R
      if (lctx && stale) {
        if (layer.width !== Math.round(w * dpr) || layer.height !== Math.round(h * dpr)) {
          layer.width = Math.round(w * dpr); layer.height = Math.round(h * dpr)
        }
        lctx.setTransform(1, 0, 0, 1, 0, 0)
        lctx.clearRect(0, 0, layer.width, layer.height)
        lctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        drawSurface(lctx, cam, cx, cy, R, w, h)
        const a = proj(ANCHOR)
        cached = { lat: lat0, lon: lon0, t, w, h, dpr, ax: a.X, ay: a.Y }
      }
      if (lctx && cached) {
        const a = proj(ANCHOR)
        ctx.save()
        ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip()
        ctx.globalCompositeOperation = 'lighter'
        ctx.drawImage(layer, a.X - cached.ax, a.Y - cached.ay, w, h)
        ctx.restore()
      } else {
        drawSurface(ctx, cam, cx, cy, R, w, h)   // no second canvas available: draw directly
      }

      // Records coming in: a ring that opens and fades over a city, in the colour of its result.
      ctx.lineWidth = 1.4
      L.pings.forEach((xyz, i) => {
        const ph = ((t + i * 1.37) % 11) / 2.8
        if (ph > 1) return
        const p = proj(xyz)
        if (p.Z < 0.05) return
        const rad = 3 + 30 * (1 - Math.pow(1 - ph, 3))
        ctx.globalAlpha = (1 - ph) * 0.95
        ctx.strokeStyle = ctx.fillStyle = RESULT_COLOURS[i % RESULT_COLOURS.length]
        ctx.beginPath(); ctx.ellipse(p.X, p.Y, rad, rad * p.Z, 0, 0, TAU); ctx.stroke()
        ctx.fillRect(p.X - 1.4, p.Y - 1.4, 2.8, 2.8)
      })
      // A tap lands like a record: a ring opens where the finger touched.
      for (const tap of taps) {
        const ph = tap.age / 1.6
        if (ph > 1) continue
        const ease = 1 - Math.pow(1 - ph, 3)
        ctx.globalAlpha = 1 - ph
        ctx.strokeStyle = RESULT_COLOURS[Math.floor(tap.x + tap.y) % RESULT_COLOURS.length]
        ctx.lineWidth = 2.2 * (1 - ph) + 0.6
        ctx.beginPath(); ctx.arc(tap.x, tap.y, 6 + 90 * ease, 0, TAU); ctx.stroke()
        ctx.beginPath(); ctx.arc(tap.x, tap.y, 3 + 40 * ease, 0, TAU); ctx.stroke()
      }
      ctx.globalAlpha = 1

      // Haze that swallows lights near the horizon.
      ctx.globalCompositeOperation = 'source-over'
      const haze = ctx.createRadialGradient(cx, cy, R * 0.86, cx, cy, R)
      haze.addColorStop(0, 'rgba(3,5,12,0)')
      haze.addColorStop(1, 'rgba(6,9,22,0.92)')
      ctx.fillStyle = haze
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill()

      // Airglow on the limb, and a faint dawn on one side.
      ctx.globalCompositeOperation = 'lighter'
      const atm = ctx.createRadialGradient(cx, cy, R * 0.965, cx, cy, R * 1.04)
      atm.addColorStop(0, 'rgba(60,70,255,0)')
      atm.addColorStop(0.4, 'rgba(70,90,255,0.12)')
      atm.addColorStop(0.466, 'rgba(150,175,255,0.85)')
      atm.addColorStop(0.5, 'rgba(90,110,255,0.34)')
      atm.addColorStop(0.66, 'rgba(110,70,255,0.09)')
      atm.addColorStop(1, 'rgba(70,60,255,0)')
      ctx.fillStyle = atm
      ctx.fillRect(0, 0, w, h)
      const da = -0.28 + 0.03 * Math.sin(t * 0.05)
      const dx = cx + R * Math.sin(da), dy = cy - R * Math.cos(da)
      const dawn = ctx.createRadialGradient(dx, dy, 0, dx, dy, h * 0.9)
      dawn.addColorStop(0, 'rgba(190,90,255,0.32)')
      dawn.addColorStop(0.4, 'rgba(120,80,255,0.09)')
      dawn.addColorStop(1, 'rgba(90,70,255,0)')
      ctx.fillStyle = dawn
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'source-over'
    },
  }
}

export default function OrbitScene() {
  const ref = useRef<HTMLCanvasElement>(null)
  useScene(ref, createOrbit, { dprCap: 1.5, fps: 40, still: 24 })
  return <canvas ref={ref} className="scene-canvas" aria-hidden="true" />
}
