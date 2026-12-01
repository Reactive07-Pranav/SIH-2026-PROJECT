import { deltaE2000, reachableLab, type Lab } from './colour'
import type { Group, Reaction, ReferenceData } from '../reference/types'
import type { Classification } from '../config'

/**
 * Twin of BACKEND/app/reference/identify.py. One rule, applied to one reagent kit:
 *  - CIEDE2000 from the sample to every reference colour of the kit;
 *  - nothing within MATCH_MAX                      -> inconclusive (no listed reaction matches);
 *  - candidates = every substance within best + WINDOW (indistinguishable by colour);
 *  - all candidates drugs -> positive; all other substances -> negative; a mix -> inconclusive.
 * A poor chart fit widens the window, so it can only make a verdict more cautious.
 */
export const MATCH_MAX = 15
export const WINDOW = 6

const camera = new WeakMap<Reaction, Lab>()
/** What a calibrated phone photo of this reaction reads: the source colour floored into sRGB (see reachableLab). */
export function matchLab(r: Reaction): Lab {
  let lab = camera.get(r)
  if (!lab) camera.set(r, (lab = reachableLab(r.lab)))
  return lab
}

export interface Candidate {
  substance: string
  name: string
  group: Group
  deltaE: number
  reaction: string
  colourName: string
  srgb: number[]
  bac?: number
}

export interface Identification {
  kit: string
  verdict: Classification
  reason: 'drug' | 'other' | 'mixed' | 'no-match'
  deltaE: number
  best: Candidate
  candidates: Candidate[]
  ranked: Candidate[]
  nearestDrug: number | null
  nearestOther: number | null
  window: number
}

export function identify(lab: readonly number[], kit: string, ref: ReferenceData, calibrationError = 0): Identification {
  const refs = ref.reactions.filter(r => r.kit === kit)
  if (!refs.length) throw new Error(`Unknown kit ${kit}`)
  const subs = new Map(ref.substances.map(s => [s.id, s]))
  const window = WINDOW + Math.max(0, calibrationError - 2)

  const perSub = new Map<string, Candidate>()
  for (const r of refs) {
    const d = deltaE2000(lab, matchLab(r))
    const prev = perSub.get(r.substance)
    if (prev && prev.deltaE <= d) continue
    const s = subs.get(r.substance)
    perSub.set(r.substance, {
      substance: r.substance, name: s?.name ?? r.substance, group: s?.group ?? 'other',
      deltaE: Math.round(d * 100) / 100, reaction: r.id, colourName: r.colourName, srgb: r.srgb,
      ...(r.bac !== undefined ? { bac: r.bac } : {}),
    })
  }
  const ranked = [...perSub.values()].sort((a, b) => a.deltaE - b.deltaE)
  const best = ranked[0]
  const candidates = ranked.filter(c => c.deltaE <= Math.min(MATCH_MAX, best.deltaE + window))
  const nearest = (g: Group) => ranked.find(c => c.group === g)?.deltaE ?? null

  let verdict: Classification, reason: Identification['reason']
  if (best.deltaE > MATCH_MAX) { verdict = 'inconclusive'; reason = 'no-match' }
  else {
    const groups = new Set(candidates.map(c => c.group))
    if (groups.size === 1 && groups.has('drug')) { verdict = 'positive'; reason = 'drug' }
    else if (groups.size === 1) { verdict = 'negative'; reason = 'other' }
    else { verdict = 'inconclusive'; reason = 'mixed' }
  }
  return {
    kit, verdict, reason, deltaE: best.deltaE, best, candidates, ranked: ranked.slice(0, 8),
    nearestDrug: nearest('drug'), nearestOther: nearest('other'), window,
  }
}

/** othersSilent: the kit lists a colour for the drug candidates but none for the others (separation is then nominal). */
export interface NextTest { kit: string; separation: number; covered: number; othersSilent: boolean }

/**
 * After an inconclusive result: which other reagent best separates the drugs from the other substances still in
 * the running? Score = the smallest CIEDE2000 between any drug's colour and any other substance's colour with that
 * reagent (bigger = easier to tell apart), counting only reagents that have data for at least one of each.
 */
export function suggestNextTest(result: Identification, ref: ReferenceData): NextTest | null {
  const drugs = result.candidates.filter(c => c.group === 'drug').map(c => c.substance)
  const others = result.candidates.filter(c => c.group === 'other').map(c => c.substance)
  if (!drugs.length || !others.length) return null
  let best: NextTest | null = null
  for (const kit of ref.kits) {
    if (kit.id === result.kit || kit.kind === 'alcohol') continue
    const rs = ref.reactions.filter(r => r.kit === kit.id)
    const dr = rs.filter(r => drugs.includes(r.substance))
    const ot = rs.filter(r => others.includes(r.substance))
    if (!dr.length) continue
    // A drug that reacts while the other substance gives no listed colour is a clear separation too.
    let sep = ot.length ? Infinity : MATCH_MAX * 2
    for (const a of dr) for (const b of ot) sep = Math.min(sep, deltaE2000(matchLab(a), matchLab(b)))
    const covered = new Set(dr.map(r => r.substance)).size
    if (sep <= WINDOW) continue
    if (!best || covered > best.covered || (covered === best.covered && sep > best.separation)) {
      best = { kit: kit.id, separation: Math.round(sep * 10) / 10, covered, othersSilent: !ot.length }
    }
  }
  return best
}
