import { useEffect, useState, type CSSProperties } from 'react'
import { useI18n } from '../i18n'
import { useReference } from '../reference'
import { MATCH_MAX, type Identification } from '../pipeline/identify'
import { Swatch } from './ui'

const KIT_KEY = 'kit'

/** The reagent kit the officer is using; remembered on this device. */
export function useKit(): [string, (id: string) => void] {
  const { data } = useReference()
  const [kit, setKit] = useState<string>(() => {
    try { return localStorage.getItem(KIT_KEY) ?? 'marquis' } catch { return 'marquis' }
  })
  useEffect(() => {
    if (!data.kits.some(k => k.id === kit)) setKit(data.kits[0]?.id ?? 'marquis')
  }, [data, kit])
  const choose = (id: string) => {
    setKit(id)
    try { localStorage.setItem(KIT_KEY, id) } catch { /* private mode */ }
  }
  return [kit, choose]
}

export function KitSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { t } = useI18n()
  const { data } = useReference()
  const kit = data.kits.find(k => k.id === value)
  // Alphabetical: the database returns kits in no fixed order, and officers look for a kit by its name.
  const drugs = data.kits.filter(k => k.kind === 'drug').sort((a, b) => a.name.localeCompare(b.name))
  const alcohol = data.kits.filter(k => k.kind === 'alcohol')
  return (
    <div className="kit">
      <label className="field">
        <span>{t('kit.label')}</span>
        <select value={value} onChange={e => onChange(e.target.value)}>
          <optgroup label={t('kit.drugs')}>
            {drugs.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
          </optgroup>
          <optgroup label={t('kit.alcohol')}>
            {alcohol.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
          </optgroup>
        </select>
      </label>
      {kit && (
        <p className="kit-info">
          <b>{t('kit.detects')}</b> {kit.detects.join(', ')}
          <span>{kit.kind === 'alcohol' ? t('kit.readAlcohol') : t('kit.readDrug')}</span>
        </p>
      )}
    </div>
  )
}

/** Closest reference colours, nearest first; rows indistinguishable from the best match are shaded. */
export function MatchList({ result, limit = 6 }: { result: Identification; limit?: number }) {
  const { t } = useI18n()
  const cutoff = Math.min(MATCH_MAX, result.best.deltaE + result.window)
  return (
    <figure className="matches">
      <ol>
        {result.ranked.slice(0, limit).map((c, n) => {
          const inWindow = c.deltaE <= cutoff
          return (
            <li key={c.substance} className={`m-row${inWindow ? ' m-cand' : ''} m-${c.group}`}
                style={{ '--n': n, '--ref': c.srgb.join(' ') } as CSSProperties}>
              <Swatch rgb={c.srgb} size={24} label={c.colourName} />
              <span className="m-name">
                <b>{c.name}</b>
                <small><span className={`m-group m-group-${c.group}`}>{t(`group.${c.group}`)}</span> · {c.colourName}</small>
              </span>
              <span className="m-bar" aria-hidden="true">
                <i style={{ width: `${Math.min(100, (c.deltaE / (MATCH_MAX * 1.6)) * 100)}%` }} />
              </span>
              <b className="m-de num">ΔE {c.deltaE.toFixed(1)}</b>
            </li>
          )
        })}
      </ol>
      <figcaption className="hint">{t('result.window', { w: result.window.toFixed(0) })}</figcaption>
    </figure>
  )
}
