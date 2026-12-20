import { useCallback, useEffect, useState } from 'react'
import { Archive, Bell, Check, CheckCheck, Clock3, RefreshCw } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'

type Notification = {
  id: string
  category: 'deadline' | 'overdue' | 'follow_up' | 'system'
  severity: 'info' | 'attention' | 'urgent'
  title: string
  body: string
  action_label: string | null
  action_path: string | null
  read_at: string | null
  created_at: string
}

export function NotificationsPage() {
  const [items, setItems] = useState<Notification[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [showRead, setShowRead] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const { data, error: queryError } = await getSupabaseClient()
        .from('academic_notifications')
        .select('id,category,severity,title,body,action_label,action_path,read_at,created_at')
        .is('dismissed_at', null)
        .order('created_at', { ascending: false })
        .limit(100)
      if (queryError) throw queryError
      setItems((data ?? []) as Notification[])
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your notifications.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function update(id: string, values: { read_at?: string | null; dismissed_at?: string }) {
    setSaving(true)
    setError('')
    try {
      const { error: updateError } = await getSupabaseClient()
        .from('academic_notifications').update(values).eq('id', id)
      if (updateError) throw updateError
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this notification.')
    } finally {
      setSaving(false)
    }
  }

  async function markAllRead() {
    setSaving(true)
    setError('')
    try {
      const { error: updateError } = await getSupabaseClient()
        .from('academic_notifications').update({ read_at: new Date().toISOString() })
        .is('read_at', null).is('dismissed_at', null)
      if (updateError) throw updateError
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark notifications as read.')
    } finally {
      setSaving(false)
    }
  }

  const unread = items.filter(item => !item.read_at)
  const visible = showRead ? items : unread

  return <section className="page-section academic-workspace notifications-page">
    <div className="eyebrow">PROACTIVE INTELLIGENCE</div>
    <h1>Notifications</h1>
    <p className="muted">Important changes and reminders from your academic workspace, gathered in one private inbox.</p>
    {error && <p className="academic-error" role="alert">{error}</p>}
    <div className="academic-toolbar">
      <strong>{unread.length} unread · {items.length} in inbox</strong>
      <div className="notification-toolbar-actions">
        <button className="academic-add" disabled={saving || unread.length === 0} onClick={() => void markAllRead()}><CheckCheck size={14}/> Mark all read</button>
        <button className="academic-add" onClick={() => setShowRead(value => !value)}>{showRead ? 'Unread only' : 'Show all'}</button>
        <button className="academic-add" onClick={() => void load()} aria-label="Refresh notifications"><RefreshCw size={14}/></button>
      </div>
    </div>
    {loading ? <div className="academic-loading">Loading notifications…</div> : visible.length === 0 ? <div className="empty-panel"><Bell size={24}/><h2>{items.length ? 'You are all caught up' : 'Your inbox is ready'}</h2><p>{items.length ? 'There are no unread notifications.' : 'LEON will place deadline and follow-up reminders here when proactive checks are enabled.'}</p></div> : <div className="notifications-list">
      {visible.map(item => <article className={'notification-item '+(item.read_at ? 'is-read' : 'is-unread')+' severity-'+item.severity} key={item.id}>
        <div className="notification-indicator">{item.read_at ? <Check size={15}/> : <span/>}</div>
        <div className="notification-content">
          <div className="notification-meta"><span>{item.category.replace('_', ' ')}</span><span><Clock3 size={12}/>{new Date(item.created_at).toLocaleString()}</span></div>
          <strong>{item.title}</strong>
          {item.body && <p>{item.body}</p>}
          <div className="notification-actions">
            {!item.read_at && <button disabled={saving} onClick={() => void update(item.id, { read_at: new Date().toISOString() })}><Check size={13}/> Mark read</button>}
            <button disabled={saving} onClick={() => void update(item.id, { dismissed_at: new Date().toISOString() })}><Archive size={13}/> Dismiss</button>
          </div>
        </div>
      </article>)}
    </div>}
  </section>
}
