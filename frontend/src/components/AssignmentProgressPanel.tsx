import { FormEvent, useCallback, useEffect, useState } from 'react'
import { Check, Circle, Plus, Trash2, X } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'

type Assignment = { id: string; title: string }
type ChecklistItem = { id: string; title: string; notes: string | null; due_on: string | null; position: number; is_completed: boolean }
type FollowUp = { id: string; title: string; notes: string | null; due_at: string | null; status: string }

export function AssignmentProgressPanel({ assignment, onClose }: { assignment: Assignment; onClose: () => void }) {
  const [items, setItems] = useState<ChecklistItem[]>([])
  const [followUps, setFollowUps] = useState<FollowUp[]>([])
  const [itemTitle, setItemTitle] = useState('')
  const [followUpTitle, setFollowUpTitle] = useState('')
  const [followUpDue, setFollowUpDue] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const db = getSupabaseClient()
      const [i, f] = await Promise.all([
        db.from('assignment_checklist_items').select('id,title,notes,due_on,position,is_completed').eq('assignment_id', assignment.id).order('position').order('created_at'),
        db.from('academic_follow_ups').select('id,title,notes,due_at,status').eq('assignment_id', assignment.id).order('due_at', { ascending: true, nullsFirst: false }),
      ])
      if (i.error) throw i.error
      if (f.error) throw f.error
      setItems(i.data ?? []); setFollowUps(f.data ?? [])
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load assignment progress.') }
    finally { setLoading(false) }
  }, [assignment.id])
  useEffect(() => { void load() }, [load])

  const completed = items.filter(item => item.is_completed).length
  const progress = items.length ? Math.round(completed / items.length * 100) : 0

  async function addItem(event: FormEvent) {
    event.preventDefault()
    if (!itemTitle.trim()) return
    setBusy(true); setError('')
    try {
      const db = getSupabaseClient()
      const { data: { user } } = await db.auth.getUser()
      if (!user) throw new Error('Please sign in again.')
      const { error: dbError } = await db.from('assignment_checklist_items').insert({ user_id: user.id, assignment_id: assignment.id, title: itemTitle.trim(), position: items.length })
      if (dbError) throw dbError
      setItemTitle(''); await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not add checklist item.') }
    finally { setBusy(false) }
  }

  async function toggleItem(item: ChecklistItem) {
    setBusy(true); setError('')
    try {
      const { error: dbError } = await getSupabaseClient().from('assignment_checklist_items').update({ is_completed: !item.is_completed, completed_at: item.is_completed ? null : new Date().toISOString() }).eq('id', item.id)
      if (dbError) throw dbError
      await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update checklist item.') }
    finally { setBusy(false) }
  }

  async function deleteItem(id: string) {
    setBusy(true); setError('')
    try {
      const { error: dbError } = await getSupabaseClient().from('assignment_checklist_items').delete().eq('id', id)
      if (dbError) throw dbError
      await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not delete checklist item.') }
    finally { setBusy(false) }
  }

  async function addFollowUp(event: FormEvent) {
    event.preventDefault()
    if (!followUpTitle.trim()) return
    setBusy(true); setError('')
    try {
      const db = getSupabaseClient()
      const { data: { user } } = await db.auth.getUser()
      if (!user) throw new Error('Please sign in again.')
      const { error: dbError } = await db.from('academic_follow_ups').insert({ user_id: user.id, assignment_id: assignment.id, title: followUpTitle.trim(), due_at: followUpDue ? new Date(followUpDue).toISOString() : null })
      if (dbError) throw dbError
      setFollowUpTitle(''); setFollowUpDue(''); await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not add follow-up.') }
    finally { setBusy(false) }
  }

  async function completeFollowUp(item: FollowUp) {
    setBusy(true); setError('')
    try {
      const next = item.status === 'completed' ? 'open' : 'completed'
      const { error: dbError } = await getSupabaseClient().from('academic_follow_ups').update({ status: next, completed_at: next === 'completed' ? new Date().toISOString() : null }).eq('id', item.id)
      if (dbError) throw dbError
      await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not update follow-up.') }
    finally { setBusy(false) }
  }

  return <div className="assignment-progress-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <section className="assignment-progress-panel" role="dialog" aria-modal="true" aria-labelledby="assignment-progress-title">
      <header><div><span className="eyebrow">ASSIGNMENT PROGRESS</span><h2 id="assignment-progress-title">{assignment.title}</h2></div><button type="button" onClick={onClose} aria-label="Close progress panel"><X size={18}/></button></header>
      <div className="assignment-progress-summary"><div><strong>{progress}%</strong><span>{completed} of {items.length} checklist items complete</span></div><div className="assignment-progress-track"><span style={{ width: progress + '%' }}/></div></div>
      {error && <p className="academic-error" role="alert">{error}</p>}
      <section className="assignment-progress-section"><h3>Checklist</h3>
        {loading ? <p className="muted">Loading progress…</p> : items.length ? <div className="assignment-checklist">{items.map(item => <div className="assignment-checklist-row" key={item.id}><button type="button" disabled={busy} onClick={() => void toggleItem(item)} aria-label={item.is_completed ? 'Mark incomplete' : 'Mark complete'}>{item.is_completed ? <Check size={16}/> : <Circle size={16}/>}</button><span className={item.is_completed ? 'completed-text' : ''}>{item.title}</span><button type="button" disabled={busy} onClick={() => void deleteItem(item.id)} aria-label="Delete checklist item"><Trash2 size={14}/></button></div>)}</div> : <p className="muted">Add the steps needed to finish this assignment.</p>}
        <form className="assignment-progress-add" onSubmit={addItem}><input value={itemTitle} onChange={event => setItemTitle(event.target.value)} placeholder="Add a checklist item…" aria-label="New checklist item"/><button type="submit" disabled={busy || !itemTitle.trim()}><Plus size={15}/> Add</button></form>
      </section>
      <section className="assignment-progress-section"><h3>Follow-ups</h3>{followUps.length ? <div className="assignment-checklist">{followUps.map(item => <div className="assignment-checklist-row" key={item.id}><button type="button" disabled={busy} onClick={() => void completeFollowUp(item)} aria-label="Toggle follow-up completion">{item.status === 'completed' ? <Check size={16}/> : <Circle size={16}/>}</button><span className={item.status === 'completed' ? 'completed-text' : ''}>{item.title}{item.due_at && <small>{new Date(item.due_at).toLocaleString()}</small>}</span></div>)}</div> : <p className="muted">No follow-ups scheduled.</p>}
        <form className="assignment-followup-form" onSubmit={addFollowUp}><input value={followUpTitle} onChange={event => setFollowUpTitle(event.target.value)} placeholder="What needs following up?" aria-label="Follow-up title"/><label>Due (optional)<input type="datetime-local" value={followUpDue} onChange={event => setFollowUpDue(event.target.value)}/></label><button type="submit" disabled={busy || !followUpTitle.trim()}><Plus size={15}/> Add follow-up</button></form>
      </section>
    </section>
  </div>
}
