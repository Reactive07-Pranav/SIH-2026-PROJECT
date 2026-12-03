import { useEffect, type RefObject } from 'react'
import { prefersReducedMotion } from '../scenes/engine'

const PRESSABLE = '.btn, .demo-row, a.rec, .tabbar a, .topnav a, .shutter'
/** Presses that deserve a tick of haptic feedback on phones that support it (Android). */
const HAPTIC = '.btn-primary, .shutter, .viewport-tap img'

/**
 * Touch feedback for the whole app, installed once: a ripple that spreads from the exact point pressed, and a short
 * vibration on the main actions. One delegated listener, so it covers elements rendered later too.
 */
export function installPressFeedback() {
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !(e.target instanceof Element)) return
    if (e.target.closest(HAPTIC) && 'vibrate' in navigator) {
      try { navigator.vibrate(e.target.closest('.viewport-tap img') ? 8 : 12) } catch { /* blocked: fine */ }
    }
    const el = e.target.closest<HTMLElement>(PRESSABLE)
    if (!el || el.matches(':disabled') || prefersReducedMotion()) return
    const b = el.getBoundingClientRect()
    const dot = document.createElement('span')
    dot.className = 'ripple'
    dot.setAttribute('aria-hidden', 'true')
    dot.style.setProperty('--x', `${e.clientX - b.left}px`)
    dot.style.setProperty('--y', `${e.clientY - b.top}px`)
    dot.style.setProperty('--d', `${Math.hypot(b.width, b.height) * 2}px`)
    dot.addEventListener('animationend', () => dot.remove(), { once: true })
    el.appendChild(dot)
  }, { passive: true })
}

/**
 * Makes `target` lean toward the pointer or finger anywhere in `area`: it drifts a little toward it, its highlight
 * follows (CSS vars --mx, --my, --hx, --hy), and it squashes while pressed (`.pressed`).
 * `ready`: pass true once both elements are rendered (the effect re-binds when it changes).
 */
export function useTilt(area: RefObject<HTMLElement>, target: RefObject<HTMLElement>, ready: boolean, reach = 22) {
  useEffect(() => {
    const a = area.current, el = target.current
    if (!a || !el || prefersReducedMotion()) return
    // At most one restyle per frame, however fast the pointer reports (mice and touch screens send up to 240 Hz).
    let pending: { x: number; y: number } | null = null, frame = 0
    const apply = () => {
      frame = 0
      if (!pending) return
      const b = el.getBoundingClientRect()
      const nx = Math.max(-1, Math.min(1, (pending.x - (b.left + b.width / 2)) / (b.width * 0.75)))
      const ny = Math.max(-1, Math.min(1, (pending.y - (b.top + b.height / 2)) / (b.height * 0.75)))
      pending = null
      el.style.setProperty('--mx', `${(nx * reach).toFixed(1)}px`)
      el.style.setProperty('--my', `${(ny * reach).toFixed(1)}px`)
      el.style.setProperty('--hx', `${(32 + nx * 22).toFixed(1)}%`)
      el.style.setProperty('--hy', `${(28 + ny * 22).toFixed(1)}%`)
    }
    const lean = (e: PointerEvent) => {
      pending = { x: e.clientX, y: e.clientY }
      if (!frame) frame = requestAnimationFrame(apply)
    }
    const press = (e: PointerEvent) => {
      lean(e)
      const b = el.getBoundingClientRect()
      if (Math.hypot(e.clientX - (b.left + b.width / 2), e.clientY - (b.top + b.height / 2)) < b.width * 0.6) el.classList.add('pressed')
    }
    const release = () => el.classList.remove('pressed')
    const settle = () => {
      release(); pending = null
      if (frame) { cancelAnimationFrame(frame); frame = 0 }
      for (const v of ['--mx', '--my', '--hx', '--hy']) el.style.removeProperty(v)
    }
    a.addEventListener('pointermove', lean, { passive: true })
    a.addEventListener('pointerdown', press, { passive: true })
    a.addEventListener('pointerleave', settle)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', settle)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      a.removeEventListener('pointermove', lean)
      a.removeEventListener('pointerdown', press)
      a.removeEventListener('pointerleave', settle)
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', settle)
    }
  }, [area, target, ready, reach])
}

/** Adds `.in` to every `.reveal` element the first time it scrolls into view. */
export function useReveal() {
  useEffect(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>('.reveal:not(.in)'))
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
      els.forEach(el => el.classList.add('in'))
      return
    }
    const io = new IntersectionObserver(entries => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        e.target.classList.add('in')
        io.unobserve(e.target)
      }
    }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' })
    els.forEach(el => io.observe(el))
    return () => io.disconnect()
  }, [])
}
