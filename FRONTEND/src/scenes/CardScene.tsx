import { useRef } from 'react'
import { getReference } from '../reference'
import { srgb8ToLab } from '../pipeline/colour'
import { identify } from '../pipeline/identify'
import { SCENE_FONT, clamp01, easeInOut, easeOut, lerp, setTracking, useScene, type Renderer } from './engine'

/*
 * The calibration pipeline, filmed: a 24-patch ColorChecker photographed at an angle under a warm street lamp, the
 * officer's five taps, the chart flattened, a scan line restoring every patch to its X-Rite reference colour, and the
 * test read against every Marquis reference colour. Patch colours, the test colour and the final ranking all come from
 * the reference dataset and the real matching code, so the film shows what the app actually computes.
 */

type RGB = readonly number[]
type Pt = [number, number]

const LOOP = 13
const ref = getReference()
const PATCHES = ref.chart.patches
const PAD: RGB = ref.reactions.find(r => r.id === 'marquis:heroin:1')?.srgb ?? [120, 24, 74]
const RANKED = identify(srgb8ToLab(PAD), 'marquis', ref).ranked.slice(0, 3)
const STRIP_PAPER: RGB = [236, 236, 230]
// What a sodium lamp does to every colour on the chart.
const cast = ([r, g, b]: RGB): RGB => [Math.min(255, r * 1.02 + 18), Math.min(255, g * 0.92 + 10), b * 0.66 + 4]
const css = (c: RGB, a = 1) => `rgba(${c.map(Math.round).join(',')},${a})`

// Chart space: 6 × 4 cells of 70; patches are 58-wide squares; the strip sits to the right.
const CARD_W = 420, CARD_H = 280, CELL = 70, P = 58, IN = (CELL - P) / 2
const TILTED: Pt[] = [[34, 42], [402, 4], [446, 272], [-6, 290]]
const FLAT: Pt[] = [[0, 12], [CARD_W, 12], [CARD_W, CARD_H + 12], [0, CARD_H + 12]]
const TAPS: Pt[] = [[IN, IN], [CARD_W - IN, IN], [CARD_W - IN, CARD_H - IN], [IN, CARD_H - IN], [480, 52]]
const TAP_AT = [1.2, 1.8, 2.4, 3.0, 3.6]

export interface CardSceneLabels { mark: string; warp: string; correct: string; read: string }

export function createCard(canvas: HTMLCanvasElement, labels: CardSceneLabels, tracked: boolean): Renderer | null {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null

  return {
    draw({ t, w, h, dpr }) {
      const T = t % LOOP
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)

      const S = Math.min(w / 600, h / 520)
      const ox = w / 2 - 262 * S, oy = h / 2 - 246 * S
      const L = (u: number, v: number): Pt => [ox + u * S, oy + v * S]

      const k = easeInOut((T - 4.4) / 1.7)
      const corners = TILTED.map((c, i) => L(lerp(c[0], FLAT[i][0], k), lerp(c[1], FLAT[i][1], k)))
      const M = (u: number, v: number): Pt => {
        const s = u / CARD_W, q = v / CARD_H
        const [a, b, c, d] = corners
        return [
          (1 - s) * (1 - q) * a[0] + s * (1 - q) * b[0] + s * q * c[0] + (1 - s) * q * d[0],
          (1 - s) * (1 - q) * a[1] + s * (1 - q) * b[1] + s * q * c[1] + (1 - s) * q * d[1],
        ]
      }
      const poly = (pts: Pt[]) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath() }
      const quad = (u0: number, v0: number, u1: number, v1: number) => poly([M(u0, v0), M(u1, v0), M(u1, v1), M(u0, v1)])

      const fade = clamp01(T / 0.8) * (1 - clamp01((T - (LOOP - 0.9)) / 0.9))
      ctx.globalAlpha = fade

      const [lx, ly] = L(230, 170)
      const pool = ctx.createRadialGradient(lx, ly, 0, lx, ly, 360 * S)
      pool.addColorStop(0, 'rgba(255,196,120,0.10)')
      pool.addColorStop(1, 'rgba(255,196,120,0)')
      ctx.fillStyle = pool
      ctx.fillRect(0, 0, w, h)

      // Correction sweeps across chart space between 6.3 s and 8 s.
      const scanU = lerp(-30, 540, clamp01((T - 6.3) / 1.7))
      const shown = (u: number, c: RGB) => (T > 6.3 && u < scanU ? c : cast(c))

      quad(0, 0, CARD_W, CARD_H)
      ctx.fillStyle = '#141414'
      ctx.fill()
      for (const p of PATCHES) {
        const u = p.col * CELL + IN, v = p.row * CELL + IN
        quad(u, v, u + P, v + P)
        ctx.fillStyle = css(shown(u + P / 2, p.srgb))
        ctx.fill()
      }
      quad(452, 6, 508, 274)
      ctx.fillStyle = css(shown(480, STRIP_PAPER))
      ctx.fill()
      quad(458, 30, 502, 74)
      ctx.fillStyle = css(shown(480, PAD))
      ctx.fill()

      // Lamp falloff, so chart and strip read as photographed rather than flat.
      const [sx0, sy0] = M(150, 60)
      const shade = ctx.createRadialGradient(sx0, sy0, 20 * S, sx0, sy0, 520 * S)
      shade.addColorStop(0, 'rgba(0,0,0,0)')
      shade.addColorStop(0.55, 'rgba(0,0,0,0.2)')
      shade.addColorStop(1, 'rgba(0,0,0,0.58)')
      for (const [u0, v0, u1, v1] of [[0, 0, CARD_W, CARD_H], [452, 6, 508, 274]]) {
        ctx.save(); quad(u0, v0, u1, v1); ctx.clip()
        ctx.fillStyle = shade; ctx.fillRect(0, 0, w, h)
        ctx.restore()
      }

      if (T > 6.3 && T < 8.1) {
        const [x0, y0] = M(scanU, -16), [x1, y1] = M(scanU, CARD_H + 16)
        ctx.strokeStyle = 'rgba(240,240,250,0.9)'
        ctx.lineWidth = 1
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke()
        const band = ctx.createLinearGradient(x0 - 40 * S, 0, x0, 0)
        band.addColorStop(0, 'rgba(240,240,250,0)')
        band.addColorStop(1, 'rgba(240,240,250,0.12)')
        ctx.fillStyle = band
        poly([M(scanU - 40, -16), M(scanU, -16), M(scanU, CARD_H + 16), M(scanU - 40, CARD_H + 16)])
        ctx.fill()
      }

      // The officer's taps, and the quad they define.
      const tapAlpha = 1 - clamp01((T - 5.6) / 0.6)
      const placed = TAP_AT.filter(at => T > at).length
      if (placed >= 2 && tapAlpha > 0) {
        ctx.globalAlpha = fade * tapAlpha * 0.9
        ctx.setLineDash([5, 4])
        ctx.strokeStyle = '#f0f0fa'
        ctx.lineWidth = 1
        ctx.beginPath()
        TAPS.slice(0, Math.min(placed, 4)).forEach(([u, v], i) => { const [x, y] = M(u, v); if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y) })
        if (placed >= 4) ctx.closePath()
        ctx.stroke()
        ctx.setLineDash([])
      }
      ctx.font = `600 ${Math.max(10, 12 * S)}px ${SCENE_FONT}`
      setTracking(ctx, 0)
      TAP_AT.forEach((at, i) => {
        if (T < at || tapAlpha <= 0) return
        const age = T - at
        const [x, y] = M(TAPS[i][0], TAPS[i][1])
        if (age < 0.7) {
          ctx.globalAlpha = fade * tapAlpha * (1 - age / 0.7)
          ctx.strokeStyle = '#f0f0fa'
          ctx.beginPath(); ctx.arc(x, y, 4 + 18 * easeOut(age / 0.7), 0, Math.PI * 2); ctx.stroke()
        }
        ctx.globalAlpha = fade * tapAlpha
        ctx.fillStyle = i === 4 ? '#000' : '#f0f0fa'
        ctx.strokeStyle = '#f0f0fa'
        ctx.lineWidth = 1.5
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
        ctx.fillStyle = '#f0f0fa'
        ctx.fillText(String(i + 1), x + 9, y - 8)
      })
      ctx.globalAlpha = fade

      // Ranking: the corrected test against every Marquis reference colour (real CIEDE2000 values).
      const g = easeOut((T - 8.1) / 0.6)
      if (g > 0) {
        const rowH = 34, top = 318
        ctx.font = `600 ${Math.max(10, 12 * S)}px ${SCENE_FONT}`
        RANKED.forEach((c, i) => {
          const a = easeOut((T - 8.3 - i * 0.35) / 0.5)
          if (a <= 0) return
          ctx.globalAlpha = fade * a
          const [x, y] = L(0, top + i * rowH)
          const best = i === 0
          ctx.fillStyle = css(c.srgb)
          ctx.beginPath(); ctx.arc(x + 9 * S, y, 9 * S, 0, Math.PI * 2); ctx.fill()
          ctx.lineWidth = best ? 1.5 : 1
          ctx.strokeStyle = best ? '#f0f0fa' : 'rgba(240,240,250,0.35)'
          ctx.stroke()
          setTracking(ctx, tracked ? 1.4 : 0)
          ctx.fillStyle = best ? '#f0f0fa' : 'rgba(240,240,250,0.6)'
          ctx.textAlign = 'left'
          ctx.fillText(tracked ? c.name.toUpperCase() : c.name, x + 28 * S, y + 4 * S)
          const [bx] = L(250, 0), [bw] = [200 * S]
          ctx.fillStyle = 'rgba(240,240,250,0.12)'
          ctx.fillRect(bx, y - 1, bw, 2)
          ctx.fillStyle = best ? '#f0f0fa' : 'rgba(240,240,250,0.5)'
          ctx.fillRect(bx, y - 1, bw * Math.min(1, c.deltaE / 24) * easeOut((T - 8.5 - i * 0.35) / 0.9), 2)
          setTracking(ctx, 0)
          ctx.textAlign = 'right'
          const [ex] = L(522, 0)
          ctx.fillText(`ΔE ${c.deltaE.toFixed(1)}`, ex, y + 4 * S)
          ctx.textAlign = 'left'
        })
      }

      ctx.globalAlpha = fade
      const step = T < 4.3 ? 0 : T < 6.2 ? 1 : T < 8.05 ? 2 : 3
      const text = [labels.mark, labels.warp, labels.correct, labels.read][step]
      ctx.font = `600 ${Math.max(11, 12.5 * S)}px ${SCENE_FONT}`
      setTracking(ctx, tracked ? 2.2 : 0)
      const [cx0, cy0] = L(-2, 484)
      ctx.fillStyle = 'rgba(240,240,250,0.45)'
      ctx.fillText(`${step + 1}/4`, cx0, cy0)
      ctx.fillStyle = '#f0f0fa'
      ctx.fillText(tracked ? text.toUpperCase() : text, cx0 + 44 * Math.max(0.85, S), cy0)
      const [px0] = L(-2, 0), [px1] = L(522, 0)
      ctx.fillStyle = 'rgba(240,240,250,0.14)'
      ctx.fillRect(px0, cy0 + 14, px1 - px0, 1)
      ctx.fillStyle = 'rgba(240,240,250,0.8)'
      ctx.fillRect(px0, cy0 + 14, (px1 - px0) * clamp01(T / (LOOP - 0.9)), 1)
      ctx.globalAlpha = 1
    },
  }
}

export default function CardScene({ labels, tracked = true }: { labels: CardSceneLabels; tracked?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useScene(ref, c => createCard(c, labels, tracked), { dprCap: 2, still: 10.5 }, [labels.mark, labels.read, tracked])
  return <canvas ref={ref} className="scene-canvas" aria-hidden="true" />
}
