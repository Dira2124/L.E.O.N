import { useCallback, useEffect, useState } from 'react'
import { Bell, Check, Circle, Clock3, RefreshCw } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'

type FollowUp = { id: string; title: string; notes: string | null; due_at: string | null; status: 'open' | 'completed' | 'dismissed'; assignment_id: string | null; task_id: string | null }
type ReminderPreferences = { enabled: boolean; lead_time_minutes: number; quiet_hours_start: string | null; quiet_hours_end: string | null }
type AcademicRecord = { id: string; title: string }

const defaultPreferences: ReminderPreferences = { enabled: true, lead_time_minutes: 1440, quiet_hours_start: '22:00', quiet_hours_end: '08:00' }

export function FollowUpsPage() {
  const [items, setItems] = useState<FollowUp[]>([])
  const [assignments, setAssignments] = useState<AcademicRecord[]>([])
  const [tasks, setTasks] = useState<AcademicRecord[]>([])
  const [preferences, setPreferences] = useState<ReminderPreferences>(defaultPreferences)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const db = getSupabaseClient()
      const [f, a, t, p] = await Promise.all([
        db.from('academic_follow_ups').select('id,title,notes,due_at,status,assignment_id,task_id').neq('status', 'dismissed').order('due_at', { ascending: true, nullsFirst: false }),
        db.from('assignments').select('id,title'),
        db.from('tasks').select('id,title'),
        db.from('academic_reminder_preferences').select('enabled,lead_time_minutes,quiet_hours_start,quiet_hours_end').maybeSingle(),
      ])
      for (const result of [f, a, t, p]) if (result.error) throw result.error
      setItems((f.data ?? []) as FollowUp[])
      setAssignments(a.data ?? [])
      setTasks(t.data ?? [])
      if (p.data) setPreferences({ ...(p.data as ReminderPreferences), quiet_hours_start: p.data.quiet_hours_start?.slice(0, 5) ?? null, quiet_hours_end: p.data.quiet_hours_end?.slice(0, 5) ?? null })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load your follow-ups.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void load() }, [load])

  async function updateStatus(item: FollowUp, status: FollowUp['status']) {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const { error: updateError } = await getSupabaseClient().from('academic_follow_ups').update({ status, completed_at: status === 'completed' ? new Date().toISOString() : null }).eq('id', item.id)
      if (updateError) throw updateError
      await load()
      setNotice(status === 'completed' ? 'Follow-up completed.' : status === 'dismissed' ? 'Follow-up dismissed.' : 'Follow-up reopened.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this follow-up.')
    } finally {
      setSaving(false)
    }
  }

  async function savePreferences() {
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const db = getSupabaseClient()
      const { data: { user } } = await db.auth.getUser()
      if (!user) throw new Error('Please sign in again.')
      const { error: saveError } = await db.from('academic_reminder_preferences').upsert({ user_id: user.id, ...preferences }, { onConflict: 'user_id' })
      if (saveError) throw saveError
      setNotice('Reminder preferences saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save reminder preferences.')
    } finally {
      setSaving(false)
    }
  }

  const recordLabel = (item: FollowUp) => {
    if (item.assignment_id) return 'Assignment: ' + (assignments.find(record => record.id === item.assignment_id)?.title ?? 'Unavailable')
    return 'Task: ' + (tasks.find(record => record.id === item.task_id)?.title ?? 'Unavailable')
  }
  const openItems = items.filter(item => item.status === 'open')
  const completedItems = items.filter(item => item.status === 'completed')

  return <section className="page-section academic-workspace followups-page">
    <div className="eyebrow">ACADEMIC ORGANIZATION</div>
    <h1>Follow-ups</h1>
    <p className="muted">One place to track the things you need to revisit across your courses, assignments and tasks.</p>
    <section className="followups-preferences">
      <div><span className="eyebrow">REMINDER PREFERENCES</span><h2><Bell size={17}/> Your reminders</h2><p className="muted">These preferences save your choices. Automatic notifications will be connected in the proactive intelligence phase.</p></div>
      <label className="followups-toggle"><input type="checkbox" checked={preferences.enabled} onChange={event => setPreferences(current => ({ ...current, enabled: event.target.checked }))}/> Enable reminders</label>
      <label>Remind me before due
        <select value={preferences.lead_time_minutes} onChange={event => setPreferences(current => ({ ...current, lead_time_minutes: Number(event.target.value) }))}>
          <option value={60}>1 hour</option><option value={360}>6 hours</option><option value={1440}>1 day</option><option value={2880}>2 days</option><option value={10080}>1 week</option>
        </select>
      </label>
      <div className="followups-quiet-hours"><label>Quiet hours start<input type="time" value={preferences.quiet_hours_start ?? ''} onChange={event => setPreferences(current => ({ ...current, quiet_hours_start: event.target.value || null }))}/></label><label>Quiet hours end<input type="time" value={preferences.quiet_hours_end ?? ''} onChange={event => setPreferences(current => ({ ...current, quiet_hours_end: event.target.value || null }))}/></label></div>
      <button className="academic-save" type="button" disabled={saving} onClick={() => void savePreferences()}>Save reminder preferences</button>
    </section>
    {error && <p className="academic-error" role="alert">{error}</p>}
    {notice && <p className="academic-notice" role="status">{notice}</p>}
    <div className="academic-toolbar"><strong>{openItems.length} open follow-ups</strong><button className="academic-add" onClick={() => void load()}><RefreshCw size={14}/> Refresh</button></div>
    {loading ? <div className="academic-loading">Loading follow-ups…</div> : openItems.length === 0 ? <div className="empty-panel"><Check size={24}/><h2>Nothing waiting on you</h2><p>Follow-ups you add to assignments and tasks will appear here.</p></div> : <div className="followups-list">{openItems.map(item => <article className="followups-item" key={item.id}><button disabled={saving} onClick={() => void updateStatus(item, 'completed')} aria-label={'Complete '+item.title}><Circle size={17}/></button><div><strong>{item.title}</strong><small>{recordLabel(item)}</small>{item.due_at && <span className="followups-due"><Clock3 size={12}/>{new Date(item.due_at).toLocaleString()}</span>}{item.notes && <p>{item.notes}</p>}</div><button className="followups-dismiss" disabled={saving} onClick={() => void updateStatus(item, 'dismissed')}>Dismiss</button></article>)}</div>}
    {completedItems.length > 0 && <section className="followups-completed"><h2>Completed ({completedItems.length})</h2>{completedItems.map(item => <article className="followups-item completed" key={item.id}><Check size={16}/><div><strong>{item.title}</strong><small>{recordLabel(item)}</small></div><button className="followups-dismiss" disabled={saving} onClick={() => void updateStatus(item, 'open')}>Reopen</button></article>)}</section>}
  </section>
}
