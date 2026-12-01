import { useSyncExternalStore } from 'react'
import api from '../api/client'
import { db } from '../db/db'
import bundled from './reference-data.json'
import type { ReferenceData } from './types'

export type { ReferenceData } from './types'

/**
 * The colour reference data lives in the server database (/api/reference). The app keeps the last copy it fetched in
 * IndexedDB for offline use, and ships a bundled copy so a fresh install works before it has ever been online.
 */

let current: ReferenceData = bundled as unknown as ReferenceData
let origin: 'bundled' | 'cache' | 'server' = 'bundled'
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())

function set(data: ReferenceData, from: typeof origin) {
  current = data
  origin = from
  emit()
}

let started: Promise<void> | null = null

/** Load the cached copy, then refresh from the server when online. Safe to call many times. */
export function loadReference(): Promise<void> {
  started ??= (async () => {
    try {
      const row = await db.meta.get('reference')
      if (row) set(JSON.parse(row.value) as ReferenceData, 'cache')
    } catch { /* corrupt cache: keep bundled */ }
    await refreshReference()
  })()
  return started
}

export async function refreshReference(): Promise<boolean> {
  if (!navigator.onLine) return false
  try {
    const { data } = await api.get<ReferenceData>('/api/reference')
    if (!data?.version || !Array.isArray(data.reactions)) return false
    if (data.version !== current.version || origin !== 'server') {
      await db.meta.put({ key: 'reference', value: JSON.stringify(data) })
      set(data, 'server')
    }
    return true
  } catch {
    return false
  }
}

export function getReference(): ReferenceData { return current }

export function useReference(): { data: ReferenceData; origin: typeof origin } {
  const data = useSyncExternalStore(
    cb => { listeners.add(cb); return () => listeners.delete(cb) },
    () => current,
  )
  return { data, origin }
}

export const kitById = (data: ReferenceData, id: string | undefined) => data.kits.find(k => k.id === id)
export const substanceById = (data: ReferenceData, id: string | undefined) => data.substances.find(s => s.id === id)
