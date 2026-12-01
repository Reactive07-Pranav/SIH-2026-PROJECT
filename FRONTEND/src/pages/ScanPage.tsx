import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import api from '../api/client'
import type { Classification } from '../config'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { ClassBadge, EmptyState, Notice, Swatch } from '../components/ui'
import SceneHero from '../components/SceneHero'
import ReactionScene from '../scenes/ReactionScene'
import { KitSelect, useKit } from '../components/testing'
import { kitById, useReference } from '../reference'

interface ScanResult {
  id: string
  label: string
  classification: Classification
  confidence: number
  mean_rgb: number[]
  delta_e: number
  kit: string
  candidates: { substance: string; name: string; group: 'drug' | 'other'; deltaE: number }[]
  notes: string
  created_at: string
}

interface HistoryItem {
  id: string
  label: string
  classification: Classification
  confidence: number
  mean_rgb: string
  created_at: string
}

/**
 * Phone photos can be larger than a serverless request may carry (4.5 MB on Vercel). The quick scan reads the median
 * of the centre, so a 1600 px JPEG gives the same answer: shrink anything larger before sending it.
 */
async function shrinkForUpload(file: File, maxSide = 1600, maxBytes = 1.5 * 1024 * 1024): Promise<Blob> {
  try {
    const img = await createImageBitmap(file)
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
    if (scale === 1 && file.size <= maxBytes) { img.close(); return file }
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    img.close()
    return await new Promise<Blob>((resolve) => canvas.toBlob(b => resolve(b ?? file), 'image/jpeg', 0.9))
  } catch {
    return file   // an image the browser cannot decode: let the server answer for it
  }
}

export default function ScanPage() {
  const { t, fmtDate } = useI18n()
  const { data: ref } = useReference()
  const [kit, setKit] = useKit()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ScanResult | null>(null)
  const [history, setHistory] = useState<HistoryItem[] | null>(null)

  async function loadHistory() {
    const { data } = await api.get<{ items: HistoryItem[] }>('/api/history')
    setHistory(data.items)
  }

  useEffect(() => { void loadHistory().catch(() => setHistory([])) }, [])
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  function pick(next: File | null) {
    setFile(next); setResult(null); setError(null)
    setPreview(next ? URL.createObjectURL(next) : null)
  }

  function onDrop(e: DragEvent) {
    e.preventDefault(); setDrag(false)
    const f = e.dataTransfer.files?.[0]
    if (f?.type.startsWith('image/')) pick(f)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!file) return
    setBusy(true); setError(null)
    try {
      const form = new FormData()
      const upload = await shrinkForUpload(file)
      form.append('file', upload, upload === file ? file.name : file.name.replace(/\.\w+$/, '') + '.jpg')
      form.append('kit', kit)
      const { data } = await api.post<ScanResult>('/api/scan', form)
      setResult(data)
      await loadHistory()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('scan.failed'))
    } finally { setBusy(false) }
  }

  return (
    <div className="page">
      <SceneHero media={<ReactionScene />} title={t('scan.title')} className="hero-ink">
        <Notice tone="warn" icon="scan">{t('scan.loud')}</Notice>
      </SceneHero>

      <div className="wrap stack page-body">
        <div className={result ? 'scan-grid' : 'scan-grid scan-grid-single'}>
          <form onSubmit={submit} className="panel panel-body stack">
            <KitSelect value={kit} onChange={k => { setKit(k); setResult(null) }} />
            <input ref={inputRef} type="file" accept="image/*" hidden onChange={e => pick(e.target.files?.[0] ?? null)} />
            {preview ? (
              <div className="scan-preview">
                <img src={preview} alt="" />
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => inputRef.current?.click()}>
                  <Icon name="image" size={15} />{t('scan.change')}
                </button>
              </div>
            ) : (
              <div className={`drop ${drag ? 'drop-over' : ''}`} role="button" tabIndex={0}
                   onClick={() => inputRef.current?.click()}
                   onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); inputRef.current?.click() } }}
                   onDragOver={e => { e.preventDefault(); setDrag(true) }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
                <span className="empty-icon"><Icon name="upload" size={24} /></span>
                <b>{t('scan.choose')}</b>
                <span className="hint">{t('scan.drop')}</span>
              </div>
            )}
            {error && <Notice tone="error">{error}</Notice>}
            <div>
              <button className="btn btn-primary" disabled={!file || busy}>
                <Icon name="scan" />{busy ? t('scan.running') : t('scan.run')}
              </button>
            </div>
          </form>

          {result && (
          <section className="panel" aria-live="polite">
            {(
              <div className={`panel-body scan-result verdict-${result.classification}`}>
                <div className="verdict">
                  <Icon name={result.classification} size={36} />
                  <div>
                    <div className="verdict-word verdict-word-sm">{t(`cls.${result.classification}`)}</div>
                    <p className="verdict-sub">{t('scan.match', { label: result.label })} · ΔE {result.delta_e.toFixed(1)} · {kitById(ref, result.kit)?.name ?? result.kit}</p>
                  </div>
                </div>
                {result.candidates.length > 1 && (
                  <p className="hint">{t('scan.candidates')}: {result.candidates.slice(1).map(c => `${c.name} (ΔE ${c.deltaE.toFixed(1)})`).join(', ')}</p>
                )}
                <dl className="facts">
                  <dt>{t('scan.meanRgb')}</dt>
                  <dd className="mono swatch-line"><Swatch rgb={result.mean_rgb} />{result.mean_rgb.join(', ')}</dd>
                  <dt>ΔE</dt><dd className="mono">{result.delta_e.toFixed(2)}</dd>
                </dl>
                <p className="hint">{result.notes}</p>
              </div>
            )}
          </section>
          )}
        </div>

        <section className="panel">
          <div className="panel-head"><h2>{t('scan.history')}</h2></div>
          {history === null && <div className="panel-body"><div className="skel" style={{ height: 120 }} /></div>}
          {history?.length === 0 && <EmptyState icon="image">{t('scan.empty')}</EmptyState>}
          {!!history?.length && (
            <ul className="rec-list">
              {history.map(item => (
                <li key={item.id} className="rec rec-static">
                  <Swatch rgb={item.mean_rgb ? item.mean_rgb.split(',').map(Number) : [0, 0, 0]} size={22} />
                  <span className="rec-main">
                    <span>{item.label}</span>
                    <span className="rec-meta">{fmtDate(item.created_at)}</span>
                  </span>
                  <span className="num rec-meta">{(item.confidence * 100).toFixed(0)}%</span>
                  <ClassBadge c={item.classification} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
