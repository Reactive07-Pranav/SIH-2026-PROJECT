import { useRef } from 'react'
import { easeOut, rng, useScene, type Renderer } from './engine'

/*
 * Signing, drawn: every point of y² = x³ − 3x + b over a small prime field (the same curve
 * shape as P-256, a = −3), floating as a tilted lattice. A pen walks a real double-and-add
 * chain across it, the operation a signature is built from.
 */

const P = 1021
const A = P - 3
const B = 41

type Pt = [number, number] | null

const mod = (n: number) => ((n % P) + P) % P
function pow(b: number, e: number) { let r = 1; b = mod(b); while (e > 0) { if (e & 1) r = (r * b) % P; b = (b * b) % P; e >>= 1 } return r }
const inv = (n: number) => pow(n, P - 2)

function add(p: Pt, q: Pt): Pt {
  if (!p) return q
  if (!q) return p
  const [x1, y1] = p, [x2, y2] = q
  if (x1 === x2 && mod(y1 + y2) === 0) return null
  const m = x1 === x2 && y1 === y2
    ? mod((3 * x1 * x1 + A) * inv(2 * y1))
    : mod((y2 - y1) * inv(x2 - x1))
  const x3 = mod(m * m - x1 - x2)
  return [x3, mod(m * (x1 - x3) - y1)]
}

let field: { pts: Float32Array; chain: [number, number][] } | null = null

function buildField() {
  if (field) return field
  const roots = new Map<number, number[]>()
  for (let y = 0; y < P; y++) {
    const k = (y * y) % P
    const list = roots.get(k)
    if (list) list.push(y); else roots.set(k, [y])
  }
  const pts: number[] = []
  for (let x = 0; x < P; x++) {
    const rhs = mod(((x * x) % P) * x + A * x + B)
    for (const y of roots.get(rhs) ?? []) pts.push(x, y)
  }
  const r = rng(256)
  let g: Pt = null
  for (let i = 40; i < pts.length; i += 2) if (pts[i + 1] !== 0) { g = [pts[i], pts[i + 1]]; break }
  const chain: [number, number][] = []
  let q: Pt = g
  for (let i = 0; i < 90 && g; i++) {
    q = r() < 0.55 ? add(q, q) : add(q, g)
    if (!q) q = g
    chain.push(q!)
  }
  field = { pts: new Float32Array(pts), chain }
  return field
}

export function createCurve(canvas: HTMLCanvasElement): Renderer | null {
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const F = buildField()
  const HOP = 0.75

  return {
    draw({ t, w, h, dpr }) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      // A plane tilted back like a floor, swivelling a few degrees: the far edge recedes, near points loom.
      const S = Math.min(w * 0.9, h) * 0.5
      const cx = w / 2, cy = h * 0.5
      const yaw = 0.22 * Math.sin(t * 0.05)
      const pitch = 0.86 + 0.05 * Math.sin(t * 0.037)
      const cyw = Math.cos(yaw), syw = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch)
      const project = (x: number, y: number): [number, number, number] => {
        const u = (x / P) * 2 - 1, v = (y / P) * 2 - 1
        const x1 = u * cyw, z1 = u * syw
        const y2 = v * cp - z1 * sp, z2 = v * sp + z1 * cp
        const k = 4 / (4 + z2 * 1.4)
        return [cx + x1 * k * S, cy - y2 * k * S, z2]
      }

      // Frame of the field and its axis of symmetry (every point has a mirror at −y).
      ctx.strokeStyle = 'rgba(240,240,250,0.16)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ;([[0, 0], [P, 0], [P, P], [0, P]] as const).forEach(([x, y], i) => { const [X, Y] = project(x, y); if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y) })
      ctx.closePath(); ctx.stroke()
      ctx.setLineDash([3, 5])
      ctx.strokeStyle = 'rgba(240,240,250,0.12)'
      ctx.beginPath()
      { const [x0, y0] = project(0, P / 2), [x1, y1] = project(P, P / 2); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1) }
      ctx.stroke()
      ctx.setLineDash([])

      // The points.
      ctx.globalCompositeOperation = 'lighter'
      for (let i = 0; i < F.pts.length; i += 2) {
        const [X, Y, z] = project(F.pts[i], F.pts[i + 1])
        ctx.fillStyle = `rgba(240,240,250,${(0.22 + 0.55 * (1 - (z + 1) / 2)).toFixed(3)})`
        ctx.fillRect(X - 0.9, Y - 0.9, 1.8, 1.8)
      }

      // The pen walking the chain, leaving a fading trail.
      const n = F.chain.length - 1
      const step = Math.floor(t / HOP) % n
      const f = easeOut((t % HOP) / HOP * 1.4)
      const TRAIL = 9
      ctx.lineWidth = 1
      for (let j = Math.max(0, step - TRAIL); j < step; j++) {
        const [ax, ay] = project(...F.chain[j]), [bx, by] = project(...F.chain[j + 1])
        ctx.strokeStyle = `rgba(127,208,230,${(0.08 + 0.42 * (1 - (step - j) / TRAIL)).toFixed(3)})`
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke()
      }
      const [sx, sy] = project(...F.chain[step]), [ex, ey] = project(...F.chain[step + 1])
      const px = sx + (ex - sx) * f, py = sy + (ey - sy) * f
      ctx.strokeStyle = 'rgba(160,225,240,0.95)'
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(px, py); ctx.stroke()
      ctx.fillStyle = '#f0f0fa'
      ctx.beginPath(); ctx.arc(px, py, 2.6, 0, Math.PI * 2); ctx.fill()
      if (f >= 1) {
        const arrive = 1 / 1.4
        const age = ((t % HOP) / HOP - arrive) / (1 - arrive)
        ctx.strokeStyle = `rgba(240,240,250,${(0.9 * (1 - age)).toFixed(3)})`
        ctx.beginPath(); ctx.arc(ex, ey, 4 + 10 * age, 0, Math.PI * 2); ctx.stroke()
      }
      ctx.globalCompositeOperation = 'source-over'
    },
  }
}

export default function CurveScene() {
  const ref = useRef<HTMLCanvasElement>(null)
  useScene(ref, createCurve, { dprCap: 2, fps: 45, still: 14 })
  return <canvas ref={ref} className="scene-canvas" aria-hidden="true" />
}
