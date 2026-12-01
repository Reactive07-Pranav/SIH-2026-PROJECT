import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { db, type EvidenceRecord } from '../db/db'
import { runPipeline, type PipelineOutcome } from '../pipeline'
import { suggestNextTest } from '../pipeline/identify'
import { buildEvidenceRecord } from '../records/build'
import { useAuth } from '../auth/AuthContext'
import { useI18n } from '../i18n'
import { Icon } from '../components/Icon'
import { CustodyChain, Notice, Swatch } from '../components/ui'
import { MatchList } from '../components/testing'
import { useTilt } from '../components/motion'
import { getReference, kitById, useReference } from '../reference'

export default function ResultPage() {
  const { session } = useAuth()
  const { t, fmtDate } = useI18n()
  const nav = useNavigate()
  const { data: ref } = useReference()
  const [outcome, setOutcome] = useState<PipelineOutcome | null>(null)
  const [record, setRecord] = useState<EvidenceRecord | null>(null)
  const [stage, setStage] = useState<'processing' | 'signing'>('processing')
  const [error, setError] = useState<string | null>(null)
  const heroRef = useRef<HTMLElement>(null)
  const orbRef = useRef<HTMLDivElement>(null)
  useTilt(heroRef, orbRef, Boolean(outcome && record))

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const draft = await db.drafts.get('latest')
        if (!draft) { setError(t('result.noFrame')); return }

        const bitmap = await createImageBitmap(draft.blob)
        const canvas = document.createElement('canvas')
        canvas.width = bitmap.width; canvas.height = bitmap.height
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(bitmap, 0, 0)
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)

        const oc = runPipeline(imageData, draft.corners, draft.kit ?? 'marquis', getReference())
        if (cancelled) return
        setOutcome(oc)
        setStage('signing')

        const rec = await buildEvidenceRecord(oc, draft.blob, session!.operatorId)
        if (cancelled) return
        await db.drafts.delete('latest')
        setRecord(rec)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Pipeline failed')
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (error) return (
    <div className="page page-top">
      <div className="wrap stack">
        <Notice tone="error">{error}</Notice>
        <div><button className="btn btn-primary" onClick={() => nav('/capture')}><Icon name="camera" />{t('capture.retake')}</button></div>
      </div>
    </div>
  )

  if (!outcome || !record) return (
    <div className="working" aria-busy="true">
      <span className="working-ruler" />
      <p>{stage === 'processing' ? t('result.processing') : t('result.signing')}</p>
    </div>
  )

  const c = outcome.classification
  const id = outcome.identification
  const kit = kitById(ref, outcome.kit)
  const rgb = outcome.correctedRgb
  const drugs = id.candidates.filter(x => x.group === 'drug').map(x => x.name)
  const others = id.candidates.filter(x => x.group === 'other')
  const isAlcohol = kit?.kind === 'alcohol'
  const next = c === 'inconclusive' && id.reason === 'mixed' ? suggestNextTest(id, ref) : null
  const bestRef = ref.reactions.find(r => r.id === id.best.reaction)
  const bestSource = ref.sources.find(s => s.id === bestRef?.source)
  const notDetected = ref.notDetected.filter(n => n.kit === outcome.kit)
    .map(n => ref.substances.find(s => s.id === n.substance)?.name ?? n.substance)

  const headline = (() => {
    if (id.reason === 'no-match') return t('result.noMatch')
    if (isAlcohol && id.best.bac !== undefined) return id.best.bac === 0 ? t('result.noReaction') : t('result.bac', { bac: id.best.bac.toFixed(2) })
    if (id.reason === 'mixed') return t('result.mixed')
    if (c === 'negative' && others.every(o => o.substance === 'blank')) return t('result.noReaction')
    return t('result.consistent', { names: (c === 'positive' ? drugs : others.map(o => o.name)).join(', ') })
  })()

  return (
    <div className="page result">
      <section ref={heroRef} className={`verdict-hero verdict-${c}`} style={{ ['--sample' as string]: rgb.join(' ') }}>
        <div className="orb-stage" aria-hidden="true">
          <div ref={orbRef} className="orb">{c === 'inconclusive' && <span className="orb-ring" />}</div>
        </div>
        <div className="wrap verdict-copy">
          <div className="verdict rise">
            <Icon name={c} size={56} />
            <h1 className="verdict-word">{t(`cls.${c}`)}</h1>
          </div>
          <p className="verdict-headline rise" style={{ ['--i' as string]: 1 }}>{headline}</p>
          <p className="verdict-sub rise" style={{ ['--i' as string]: 2 }}>
            {t('result.nearestKit', { d: id.deltaE.toFixed(1), kit: kit?.name ?? outcome.kit })}
          </p>
          <p className="verdict-sample rise" style={{ ['--i' as string]: 3 }}>
            <Swatch rgb={rgb} size={14} />{t('result.orb')} <span>{outcome.colourName}</span> <span className="mono">{rgb.join(', ')}</span>
          </p>
        </div>
      </section>

      <div className="wrap stack result-body">
        {!outcome.calibrated && <Notice tone="warn">{t('result.uncalibrated')}</Notice>}
        {outcome.calibrated && outcome.calibrationPoor &&
          <Notice tone="warn" icon="alert">{t('result.calibPoor', { e: outcome.calibration!.error.toFixed(1) })}</Notice>}
        {c === 'inconclusive' && <Notice tone="warn">{t('result.inconclusive')}</Notice>}
        {next && <Notice tone="info" icon="scan">{t(next.othersSilent ? 'result.nextSilent' : 'result.next', { kit: kitById(ref, next.kit)?.name ?? next.kit, d: next.separation.toFixed(0) })}</Notice>}
        {isAlcohol && <Notice tone="info" icon="alert">{t('result.alcoholNote')}</Notice>}

        <section className="panel">
          <div className="panel-head"><h2>{t('result.matches')}</h2></div>
          <div className="panel-body">
            <MatchList result={id} />
            {!!notDetected.length && <p className="hint">{t('result.notDetected', { kit: kit?.name ?? '', names: notDetected.join(', ') })}</p>}
            {bestRef && bestSource && (
              <p className="source-line">
                <span>{t('result.reference')}</span>
                <a href={bestSource.url} target="_blank" rel="noreferrer">{bestSource.title}</a>
                {bestRef.munsell && <span className="mono">Munsell {bestRef.munsell}</span>}
                {bestRef.iscc && <span className="mono">ISCC-NBS {bestRef.iscc}</span>}
              </p>
            )}
          </div>
        </section>

        <div className="result-grid">
          <section className="panel">
            <div className="panel-head"><h2>{t('custody.title')}</h2></div>
            <div className="panel-body">
              <CustodyChain signed={!!record.signatureB64} synced={record.synced === 1} sig={record.verification ?? null}
                            capturedAt={record.timestamp} syncedAt={record.syncedAt} />
              <p className="hint ok-line"><Icon name="key" size={15} />{t('result.signedSaved')}</p>
            </div>
          </section>

          <section className="panel">
            <div className="panel-body">
              <dl className="facts">
                <dt>{t('f.kit')}</dt><dd>{kit?.name}{kit?.nijCode ? ` · NIJ ${kit.nijCode}` : ''}</dd>
                <dt>{t('f.match')}</dt><dd>{id.best.name} <span className="mono t-muted">&nbsp;ΔE {id.deltaE.toFixed(2)}</span></dd>
                {outcome.calibration && (<>
                  <dt>{t('f.calib')}</dt><dd className="mono">{outcome.calibration.error.toFixed(2)}</dd>
                  <dt>{t('f.model')}</dt><dd>{outcome.calibration.model}</dd>
                  <dt>{t('f.patches')}</dt><dd className="mono">{outcome.calibration.usedPatches} / 24</dd>
                </>)}
                <dt>{t('f.recordId')}</dt><dd className="mono">{record.id}</dd>
                <dt>{t('f.time')}</dt><dd>{fmtDate(record.timestamp)}</dd>
                <dt>{t('f.gps')}</dt>
                <dd className={record.gps ? 'mono' : undefined}>{record.gps
                  ? `${record.gps.lat.toFixed(5)}, ${record.gps.lon.toFixed(5)} ±${Math.round(record.gps.accuracy)} m`
                  : t('f.gpsNone')}</dd>
                <dt>{t('f.signature')}</dt><dd className="mono truncate">{record.signatureB64}</dd>
              </dl>
            </div>
          </section>
        </div>

        <div className="btn-row">
          <button className={c === 'inconclusive' ? 'btn btn-primary btn-lg' : 'btn btn-lg'} onClick={() => nav('/capture')}>
            <Icon name="camera" />{c === 'inconclusive' ? t('capture.retake') : t('result.again')}
          </button>
          <Link className="btn btn-ghost btn-lg" to={`/records/${record.id}`}>{t('result.detail')}<Icon name="arrowRight" /></Link>
        </div>
      </div>
    </div>
  )
}
