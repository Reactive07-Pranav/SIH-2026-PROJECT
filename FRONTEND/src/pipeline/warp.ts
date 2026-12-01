import { solveLinear } from './linalg'
import type { Point } from '../db/db'

/** Minimal image shape the pipeline needs: the browser's ImageData, or a plain object in tests. */
export interface Img { width: number; height: number; data: Uint8ClampedArray | Uint8Array }

/** Homography mapping points in `from` → points in `to` (4 correspondences, h₃₃ = 1). */
export function computeHomography(from: Point[], to: Point[]): number[] {
  if (from.length !== 4 || to.length !== 4) throw new Error('Need exactly 4 point pairs')
  const A: number[][] = []
  const b: number[] = []
  for (let i = 0; i < 4; i++) {
    const { x, y } = from[i]
    const { x: u, y: v } = to[i]
    A.push([x, y, 1, 0, 0, 0, -x * u, -y * u]); b.push(u)
    A.push([0, 0, 0, x, y, 1, -x * v, -y * v]); b.push(v)
  }
  const h = solveLinear(A, b)
  return [...h, 1]
}

export function applyHomography(H: number[], p: Point): Point {
  const w = H[6] * p.x + H[7] * p.y + H[8]
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) / w,
    y: (H[3] * p.x + H[4] * p.y + H[5]) / w
  }
}

export function sampleBilinear(img: Img, x: number, y: number): [number, number, number] {
  const W = img.width, H = img.height, d = img.data
  const x0 = Math.max(0, Math.min(W - 1, Math.floor(x)))
  const y0 = Math.max(0, Math.min(H - 1, Math.floor(y)))
  const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1)
  const fx = Math.min(1, Math.max(0, x - x0)), fy = Math.min(1, Math.max(0, y - y0))
  const idx = (xx: number, yy: number) => (yy * W + xx) * 4
  const mix = (c: number) => {
    const v00 = d[idx(x0, y0) + c], v10 = d[idx(x1, y0) + c]
    const v01 = d[idx(x0, y1) + c], v11 = d[idx(x1, y1) + c]
    return (v00 * (1 - fx) + v10 * fx) * (1 - fy) + (v01 * (1 - fx) + v11 * fx) * fy
  }
  return [mix(0), mix(1), mix(2)]
}
