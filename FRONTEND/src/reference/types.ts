/** Shape of the colour reference dataset (BACKEND/scripts/build_reference_data.py, served at /api/reference). */

export type Evidence = 'munsell' | 'named' | 'interpolated'
export type Group = 'drug' | 'other'

export interface Source { id: string; title: string; publisher: string; year: number | null; url: string; note: string }
export interface Kit {
  id: string
  nijCode: string | null
  name: string
  kind: 'drug' | 'alcohol'
  preparation: string
  detects: string[]
  reactions: number
}
export interface Substance { id: string; name: string; group: Group; class: string }
export interface Reaction {
  id: string
  kit: string
  substance: string
  colourName: string
  step: number
  evidence: Evidence
  source: string
  srgb: number[]
  lab: number[]
  munsell?: string
  iscc?: number
  phase?: string
  usual?: boolean
  limitUg?: number
  bac?: number
  note?: string
}
export interface Patch { index: number; name: string; row: number; col: number; labD50: number[]; linear: number[]; srgb: number[]; lab: number[] }
export interface ReferenceData {
  version: string
  colourSpace: string
  sources: Source[]
  chart: { id: string; name: string; rows: number; cols: number; source: string; patches: Patch[] }
  kits: Kit[]
  substances: Substance[]
  reactions: Reaction[]
  notDetected: { kit: string; substance: string; source: string; note: string }[]
  iscc: { name: string; srgb: number[]; lab: number[] }[]
  thresholds?: { matchMax: number; window: number }
}
