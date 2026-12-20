import { useCallback, useEffect, useState } from 'react'
import { CalendarDays, CheckCircle2, ExternalLink, LoaderCircle, Unplug } from 'lucide-react'

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL?.trim() || 'https://l-e-o-n.onrender.com').replace(/\/+$/, '')

export function GoogleCalendarSettings({ accessToken }: { accessToken: string }) {
  const [connected, setConnected] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const request = useCallback(async (path: string, method = 'GET') => {
    const response = await fetch(`${apiBaseUrl}${path}`, {
      method,
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(typeof payload.detail === 'string' ? payload.detail : 'Google Calendar request failed.')
    return payload
  }, [accessToken])

  const refresh = useCallback(async () => {
    try {
      const result = await request('/api/integrations/google/status')
      setConnected(Boolean(result.connected))
      setNotice(result.requires_reconnect
        ? 'This connection still has the older event-management permission. Disconnect and reconnect to replace it with read-only access.'
        : '')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not check Google Calendar status.')
    } finally {
      setLoading(false)
    }
  }, [request])

  useEffect(() => { void refresh() }, [refresh])

  async function connect() {
    setBusy(true); setNotice('')
    try {
      const result = await request('/api/integrations/google/connect')
      if (typeof result.authorization_url !== 'string') throw new Error('Google authorization URL was not returned.')
      window.location.assign(result.authorization_url)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not start Google authorization.')
      setBusy(false)
    }
  }

  async function sync() {
    const approved = window.confirm('Import or update Google Calendar events in LEON for the next 90 days? This reads your Google Calendar and updates the imported copies in LEON. It will not change events in Google Calendar.')
    if (!approved) return
    setBusy(true); setNotice('')
    try {
      const start = new Date()
      const end = new Date()
      end.setDate(end.getDate() + 90)
      const params = new URLSearchParams({ time_min: start.toISOString(), time_max: end.toISOString() })
      const result = await request(`/api/integrations/google/sync?${params}`, 'POST')
      setNotice(`Imported or updated ${Number(result.imported) || 0} events for the next 90 days.`)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Calendar sync failed.')
    } finally {
      setBusy(false)
    }
  }

  async function disconnect() {
    if (!window.confirm('Disconnect Google Calendar from LEON? Imported events will remain in LEON.')) return
    setBusy(true); setNotice('')
    try {
      await request('/api/integrations/google/disconnect', 'DELETE')
      setConnected(false)
      setNotice('Google Calendar disconnected. Previously imported events remain in LEON.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not disconnect Google Calendar.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="settings-group">
    <span className="settings-label">CALENDAR INTEGRATION</span>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14, border: '1px solid var(--line, rgba(150,160,180,.2))', borderRadius: 12 }}>
      <CalendarDays size={22} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <strong>Google Calendar</strong>
        <p className="settings-footnote">{loading ? 'Checking connection…' : connected ? 'Connected · read-only access' : 'Not connected'}</p>
      </div>
      {connected && <CheckCircle2 size={17} aria-label="Connected" />}
    </div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
      {!connected
        ? <button className="theme-option" disabled={loading || busy} onClick={() => void connect()}>{busy ? <LoaderCircle className="thinking-spinner" size={15}/> : <ExternalLink size={15}/>} Connect Google Calendar</button>
        : <>
            <button className="theme-option" disabled={busy} onClick={() => void sync()}>{busy ? <LoaderCircle className="thinking-spinner" size={15}/> : <CalendarDays size={15}/>} Import next 90 days</button>
            <button className="theme-option" disabled={busy} onClick={() => void disconnect()}><Unplug size={15}/> Disconnect</button>
          </>}
    </div>
    {notice && <p className="settings-footnote" role="status">{notice}</p>}
    <p className="settings-footnote">LEON only reads and imports Google Calendar events. It cannot create, edit, or delete events in Google Calendar.</p>
  </div>
}
