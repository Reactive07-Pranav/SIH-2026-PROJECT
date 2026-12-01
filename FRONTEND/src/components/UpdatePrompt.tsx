import { useRegisterSW } from 'virtual:pwa-register/react'
import { useI18n } from '../i18n'
import { Icon } from './Icon'

const HOUR = 60 * 60 * 1000

/**
 * Registers the service worker and says when a new version has been deployed. The app works offline from a cached
 * copy, so without this a deploy only shows up after every tab is closed. The update waits for the user's tap, so a
 * capture in progress is never reloaded away.
 */
export default function UpdatePrompt() {
  const { t } = useI18n()
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      const check = () => { if (navigator.onLine) void registration.update().catch(() => { /* offline or server down */ }) }
      // Look for a new version hourly, and whenever the app comes back to the foreground.
      setInterval(check, HOUR)
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check() })
    },
  })

  if (!needRefresh) return null
  return (
    <div className="toast toast-update" role="status">
      <Icon name="sync" />
      <span>{t('update.ready')}</span>
      <button className="btn btn-primary btn-sm" onClick={() => void updateServiceWorker(true)}>{t('update.reload')}</button>
      <button className="btn btn-ghost btn-icon" onClick={() => setNeedRefresh(false)} aria-label={t('update.later')}>
        <Icon name="x" size={16} />
      </button>
    </div>
  )
}
