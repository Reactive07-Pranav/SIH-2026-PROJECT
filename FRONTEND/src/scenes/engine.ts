import { useEffect, type RefObject } from 'react'

/**
 * The app's "footage" is rendered live on canvas instead of shipped as video:
 * it stays crisp at any size, weighs a few kilobytes, and works offline in the PWA.
 */

export interface Frame { t: number; w: number; h: number; dpr: number }
export interface Renderer {
  resize?(w: number, h: number, dpr: number): void
  draw(f: Frame): void
  dispose?(): void
}

export interface SceneOptions {
  /** Device-pixel-ratio ceiling. */
  dprCap?: number
  /** Render-resolution multiplier (below 1 for fill-rate-heavy shaders). */
  scale?: number
  /** Frame-rate ceiling; slow scenes do not need 60 fps. */
  fps?: number
  /** Scene time drawn as a single still frame under reduced motion. */
  still?: number
}

export const prefersReducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Runs a renderer only while its canvas is on screen and the tab is visible. Its clock pauses with it. */
export function useScene(
  ref: RefObject<HTMLCanvasElement>,
  create: (canvas: HTMLCanvasElement) => Renderer | null,
  { dprCap = 2, scale = 1, fps = 60, still = 8 }: SceneOptions = {},
  deps: unknown[] = [],
) {
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return
    const r = create(canvas)
    if (!r) return
    const reduce = prefersReducedMotion()
    const minGap = 1000 / fps - 2
    let w = 1, h = 1, dpr = 1, raf = 0, onScreen = false, clock = 0, last = 0

    const paint = () => r.draw({ t: reduce ? still : clock, w, h, dpr })

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const gap = now - last
      if (gap < minGap) return
      clock += Math.min(0.25, gap / 1000)   // keeps real-time pace on throttled frames, without jumps
      last = now
      paint()
    }

    const sync = () => {
      const run = onScreen && !document.hidden && !reduce
      if (run && !raf) { last = performance.now(); raf = requestAnimationFrame(loop) }
      else if (!run && raf) { cancelAnimationFrame(raf); raf = 0 }
    }

    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      w = Math.max(1, rect.width); h = Math.max(1, rect.height)
      dpr = Math.min(window.devicePixelRatio || 1, dprCap) * scale
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
      r.resize?.(w, h, dpr)
      paint() // resizing clears the bitmap; repaint before the next frame
    }

    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync() }, { rootMargin: '120px' })
    io.observe(canvas)
    document.addEventListener('visibilitychange', sync)
    resize()

    return () => {
      cancelAnimationFrame(raf); raf = 0
      ro.disconnect(); io.disconnect()
      document.removeEventListener('visibilitychange', sync)
      r.dispose?.()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/** Small seeded PRNG so every render of a scene is the same composition. */
export function rng(seed: number) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x)
export const easeOut = (x: number) => 1 - Math.pow(1 - clamp01(x), 3)
export const easeInOut = (x: number) => { const v = clamp01(x); return v < 0.5 ? 4 * v * v * v : 1 - Math.pow(-2 * v + 2, 3) / 2 }
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k

export const SCENE_FONT = '"D-DIN", "Barlow", "Noto Sans Variable", "Noto Sans Devanagari Variable", system-ui, sans-serif'

/** Canvas letter-spacing where supported (Chromium, Safari 17+); Devanagari must stay untracked. */
export function setTracking(ctx: CanvasRenderingContext2D, px: number) {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string }
  if ('letterSpacing' in c) c.letterSpacing = `${px}px`
}
