import { useEffect, type RefObject } from 'react'

/**
 * The app's "footage" is rendered live on canvas instead of shipped as video:
 * it stays crisp at any size, weighs a few kilobytes, and works offline in the PWA.
 */

/** Smoothed pointer (mouse or finger) in canvas CSS px. `over` eases 0→1 while it is on the canvas; `press` jumps
 *  to 1 on a press and decays. */
export interface Pointer { x: number; y: number; over: number; press: number }
/** A recent press on the canvas, `age` seconds ago (kept for 3 s). */
export interface Tap { x: number; y: number; age: number }
export interface Frame { t: number; w: number; h: number; dpr: number; pointer: Pointer; taps: Tap[] }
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

    // Touch and mouse: scenes respond to where the finger is. Listening on window, because the footage sits behind
    // the page copy and never receives the events itself.
    const pointer: Pointer = { x: 0, y: 0, over: 0, press: 0 }
    const aim = { x: 0, y: 0, over: 0, seen: false }
    let presses: { x: number; y: number; at: number }[] = []
    // Pointer moves only record the client position; it is mapped onto the canvas once per drawn frame. Measuring the
    // canvas on every move would force a layout per event (per scene, while scrolling too), which is what stutters.
    let client: { x: number; y: number } | null = null
    const local = (cx: number, cy: number) => {
      const b = canvas.getBoundingClientRect()
      const x = cx - b.left, y = cy - b.top
      return { x, y, inside: x >= 0 && y >= 0 && x <= b.width && y <= b.height }
    }
    const track = () => {
      if (!client) return
      const p = local(client.x, client.y)
      client = null
      aim.x = p.x; aim.y = p.y; aim.over = p.inside ? 1 : 0
      if (!aim.seen) { pointer.x = p.x; pointer.y = p.y; aim.seen = true }
    }
    const onMove = (e: PointerEvent) => { client = { x: e.clientX, y: e.clientY } }
    const onDown = (e: PointerEvent) => {
      if (!onScreen) return
      const p = local(e.clientX, e.clientY)   // a press is rare: measure now so the tap lands where it was made
      if (!p.inside) return
      client = { x: e.clientX, y: e.clientY }; track()
      pointer.press = 1
      presses = [...presses.slice(-5), { x: p.x, y: p.y, at: clock }]
    }
    const onUp = (e: PointerEvent) => { if (e.pointerType !== 'mouse') aim.over = 0 }   // a lifted finger has left
    const onOut = (e: PointerEvent) => { if (!e.relatedTarget) aim.over = 0 }

    const paint = () => r.draw({
      t: reduce ? still : clock, w, h, dpr,
      pointer: reduce ? { x: w / 2, y: h / 2, over: 0, press: 0 } : pointer,
      taps: reduce ? [] : presses.filter(p => clock - p.at < 3).map(p => ({ x: p.x, y: p.y, age: clock - p.at })),
    })

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const gap = now - last
      if (gap < minGap) return
      const dt = Math.min(0.25, gap / 1000)   // keeps real-time pace on throttled frames, without jumps
      clock += dt
      last = now
      track()
      const follow = 1 - Math.exp(-dt * 7)
      pointer.x += (aim.x - pointer.x) * follow
      pointer.y += (aim.y - pointer.y) * follow
      pointer.over += (aim.over - pointer.over) * (1 - Math.exp(-dt * 4))
      pointer.press *= Math.exp(-dt * 2.2)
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
      if (!aim.seen) { pointer.x = aim.x = w / 2; pointer.y = aim.y = h / 2 }
      r.resize?.(w, h, dpr)
      paint() // resizing clears the bitmap; repaint before the next frame
    }

    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync() }, { rootMargin: '120px' })
    io.observe(canvas)
    document.addEventListener('visibilitychange', sync)
    if (!reduce) {
      window.addEventListener('pointermove', onMove, { passive: true })
      window.addEventListener('pointerdown', onDown, { passive: true })
      window.addEventListener('pointerup', onUp, { passive: true })
      window.addEventListener('pointercancel', onUp, { passive: true })
      window.addEventListener('pointerout', onOut, { passive: true })
    }
    resize()

    return () => {
      cancelAnimationFrame(raf); raf = 0
      ro.disconnect(); io.disconnect()
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      window.removeEventListener('pointerout', onOut)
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
