import { useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { useNavigate, Navigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import api from '../api/client'
import { useI18n } from '../i18n'
import { BrandMark, Icon } from '../components/Icon'
import { CustodyChain, LangToggle, Notice, Swatch, useOnline } from '../components/ui'
import { useReveal } from '../components/motion'
import { getReference } from '../reference'
import OrbitScene from '../scenes/OrbitScene'
import ReactionScene from '../scenes/ReactionScene'
import CardScene from '../scenes/CardScene'
import CurveScene from '../scenes/CurveScene'

const DEMO = [
  { id: 'OP001', pw: 'test123', role: 'OFFICER' as const },
  { id: 'admin', pw: 'admin123', role: 'SUPERVISOR' as const },
]
const REF = getReference()
const STORY = ['marquis:amphetamine:1', 'marquis:morphine:1'].map(id => {
  const r = REF.reactions.find(x => x.id === id)
  return { rgb: r?.srgb ?? [128, 128, 128], name: REF.substances.find(s => s.id === r?.substance)?.name ?? '', colour: r?.colourName ?? '' }
})
const delay = (i: number) => ({ '--i': i } as CSSProperties)

function Telemetry({ online }: { online: boolean }) {
  const { t } = useI18n()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return (
    <dl className="telemetry rise" style={delay(4)}>
      <div><dt>{t('tele.local')}</dt><dd className="num">{now.toLocaleTimeString('en-GB')}</dd></div>
      <div><dt>{t('tele.network')}</dt><dd className={online ? undefined : 't-inc'}>{online ? t('shell.online') : t('shell.offline')}</dd></div>
    </dl>
  )
}

export default function LoginPage() {
  const { session, login, register } = useAuth()
  const { t, lang } = useI18n()
  const nav = useNavigate()
  const online = useOnline()
  const idRef = useRef<HTMLInputElement>(null)
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [operatorId, setOperatorId] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [demo, setDemo] = useState(false)  // demo accounts exist only when the server was seeded
  useReveal()

  useEffect(() => {
    api.get<{ demo?: boolean }>('/api/health').then(r => setDemo(!!r.data.demo)).catch(() => setDemo(false))
  }, [])

  const sceneLabels = useMemo(() => ({
    mark: t('scene.mark'), warp: t('scene.warp'), correct: t('scene.correct'), read: t('scene.read'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [lang])

  if (session) return <Navigate to="/" replace />

  async function submit(e: FormEvent) {
    e.preventDefault(); setError(null); setBusy(true)
    try {
      if (mode === 'register') await register(operatorId.trim(), password, displayName.trim() || undefined)
      else await login(operatorId.trim(), password)
      nav('/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : t('login.failed'))
    } finally { setBusy(false) }
  }

  function backToForm() {
    window.scrollTo({ top: 0, behavior: 'smooth' })
    idRef.current?.focus({ preventScroll: true })
  }

  return (
    <div className="login">
      <header className="login-bar">
        <span className="brand" lang="en"><BrandMark size={26} /><span className="brand-word">Field Evidence Logger</span></span>
        <LangToggle />
      </header>

      <section className="login-hero">
        <div className="login-media grain" aria-hidden="true"><OrbitScene /></div>
        <div className="login-veil" aria-hidden="true" />

        <div className="wrap login-hero-inner">
          <div className="login-copy">
            <h1 className="rise">{t('login.headline')}</h1>
            <p className="login-sub rise" style={delay(1)}>{t('login.tagline')}</p>
          </div>

          <form onSubmit={submit} className="login-form rise" style={delay(2)}>
            <h2 className="sr-only">{mode === 'register' ? t('login.register') : t('login.signIn')}</h2>
            {!online && <Notice tone="warn" icon="cloudOff">{t('login.offline')}</Notice>}
            <label className="field">
              <span>{t('login.operatorId')}</span>
              <input ref={idRef} value={operatorId} onChange={e => setOperatorId(e.target.value)}
                     autoComplete="username" autoCapitalize="characters" spellCheck={false} required />
            </label>
            {mode === 'register' && (
              <label className="field">
                <span>{t('login.displayName')} <em>{t('login.optional')}</em></span>
                <input value={displayName} onChange={e => setDisplayName(e.target.value)} autoComplete="name" />
              </label>
            )}
            <label className="field">
              <span>{t('login.password')}</span>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)}
                     minLength={mode === 'register' ? 6 : undefined}
                     autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required />
            </label>
            {error && <Notice tone="error">{error}</Notice>}
            <div className="login-actions">
              <button className="btn btn-primary btn-lg" disabled={busy}>
                {busy ? t('login.working') : mode === 'register' ? t('login.register') : t('login.signIn')}
              </button>
              <p className="login-switch">
                {mode === 'login' ? t('login.needAccount') : t('login.haveAccount')}{' '}
                <button type="button" className="link-btn" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null) }}>
                  {mode === 'login' ? t('login.toRegister') : t('login.toSignIn')}
                </button>
              </p>
            </div>
            {mode === 'login' && demo && (
              <div className="demo">
                <span className="demo-title">{t('login.demo')}</span>
                <div className="demo-rows">
                  {DEMO.map(d => (
                    <button type="button" key={d.id} className="demo-row" onClick={() => { setOperatorId(d.id); setPassword(d.pw) }}>
                      <span className="mono">{d.id} / {d.pw}</span><span>{t(`role.${d.role}`)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </form>
        </div>

        <Telemetry online={online} />
        <button type="button" className="login-scroll rise" style={delay(5)}
                onClick={() => document.getElementById('story')?.scrollIntoView({ behavior: 'smooth' })}>
          {t('login.scroll')}<Icon name="chevronDown" size={18} />
        </button>
      </section>

      <section id="story" className="story story-full">
        <div className="story-media story-media-ink grain" aria-hidden="true"><ReactionScene /></div>
        <div className="story-veil" aria-hidden="true" />
        <div className="wrap">
          <div className="story-text">
            <span className="story-step reveal">01</span>
            <h2 className="reveal" style={delay(1)}>{t('story.test.title')}</h2>
            <p className="reveal" style={delay(2)}>{t('story.test.body')}</p>
            <ul className="story-key reveal" style={delay(3)}>
              {STORY.map(s => <li key={s.name} lang="en"><Swatch rgb={s.rgb} size={14} />Marquis + {s.name}: {s.colour}</li>)}
            </ul>
          </div>
        </div>
      </section>

      <section className="story">
        <div className="wrap story-grid">
          <div className="story-text">
            <span className="story-step reveal">02</span>
            <h2 className="reveal" style={delay(1)}>{t('story.cal.title')}</h2>
            <p className="reveal" style={delay(2)}>{t('story.cal.body')}</p>
          </div>
          <div className="story-frame reveal" style={delay(1)}>
            <CardScene labels={sceneLabels} tracked={lang === 'en'} />
          </div>
        </div>
      </section>

      <section className="story story-flip">
        <div className="wrap story-grid">
          <div className="story-text">
            <span className="story-step reveal">03</span>
            <h2 className="reveal" style={delay(1)}>{t('story.sign.title')}</h2>
            <p className="reveal" style={delay(2)}>{t('story.sign.body')}</p>
          </div>
          <figure className="story-frame reveal" style={delay(1)}>
            <CurveScene />
            <figcaption className="story-eq" lang="en">y² = x³ − 3x + b <span>(mod p)</span></figcaption>
          </figure>
        </div>
      </section>

      <section className="story story-end">
        <div className="wrap">
          <div className="story-text">
            <span className="story-step reveal">04</span>
            <h2 className="reveal" style={delay(1)}>{t('story.sync.title')}</h2>
            <p className="reveal" style={delay(2)}>{t('story.sync.body')}</p>
          </div>
          <div className="story-chain reveal" style={delay(3)}>
            <CustodyChain signed synced sig="verified" />
          </div>
          <button type="button" className="btn btn-primary btn-lg reveal" style={delay(4)} onClick={backToForm}>
            {t('login.signIn')}
          </button>
        </div>
      </section>

      <footer className="login-foot">
        <div className="wrap" lang="en">Field Evidence Logger · Smart India Hackathon 2026</div>
      </footer>
    </div>
  )
}
