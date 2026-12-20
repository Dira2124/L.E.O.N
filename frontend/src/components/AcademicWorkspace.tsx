import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { CalendarDays, Check, ClipboardCheck, GraduationCap, ListTodo, LoaderCircle, Pencil, Plus, Trash2, X } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'
import { CourseOutlineImporter } from './CourseOutlineImporter'
import { AssignmentProgressPanel } from './AssignmentProgressPanel'

type Course = { id: string; course_code: string | null; title: string; section: string | null; instructor: string | null }
type Task = { id: string; title: string; description: string | null; status: string; priority: string; course_id: string | null; due_on: string | null; created_at: string }
type Assignment = { id: string; title: string; description: string | null; status: string; due_at: string | null; due_on: string | null; course_id: string | null }
type Event = { id: string; title: string; description: string | null; event_type: string; starts_at: string | null; ends_at: string | null; start_date: string | null; course_id: string | null; recurrence_rule: string | null; timezone_id: string | null }
type Tab = 'tasks' | 'assignments' | 'calendar' | 'courses'
const blank = { title: '', description: '', course_id: '', priority: 'normal', due: '', starts: '', ends: '', course_code: '', section: '', instructor: '', repeat_weekly: false, weekday: 'MO', repeat_until: '' }

export function AcademicWorkspace({ initialTab }: { initialTab: 'My tasks' | 'Calendar' | 'Courses' }) {
  const [tab, setTab] = useState<Tab>(initialTab === 'My tasks' ? 'tasks' : initialTab.toLowerCase() as Tab)
  const [courses, setCourses] = useState<Course[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [events, setEvents] = useState<Event[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [form, setForm] = useState(blank)
  const [showForm, setShowForm] = useState(false)
  const [showImporter, setShowImporter] = useState(false)
  const [progressAssignment, setProgressAssignment] = useState<Assignment | null>(null)

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try {
      const db = getSupabaseClient()
      const [c, t, a, e] = await Promise.all([
        db.from('courses').select('id,course_code,title,section,instructor').order('title'),
        db.from('tasks').select('id,title,description,status,priority,course_id,due_on,created_at').order('created_at', { ascending: false }),
        db.from('assignments').select('id,title,description,status,due_at,due_on,course_id').order('due_at', { ascending: true, nullsFirst: false }),
        db.from('calendar_events').select('id,title,description,event_type,starts_at,ends_at,start_date,course_id,recurrence_rule,timezone_id').order('starts_at', { ascending: true, nullsFirst: false }),
      ])
      for (const result of [c,t,a,e]) if (result.error) throw result.error
      setCourses(c.data ?? []); setTasks(t.data ?? []); setAssignments(a.data ?? []); setEvents(e.data ?? [])
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not load your academic data.') }
    finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  function startCreate() { setEditing(null); setForm(blank); setShowForm(true); setShowImporter(false); setError(''); setNotice('') }
  function startEdit(item: any) {
    setEditing(item.id); setShowForm(true); setError(''); setNotice('')
    setForm({ ...blank, title: item.title ?? '', description: item.description ?? '', course_id: item.course_id ?? '', priority: item.priority ?? 'normal', due: item.due_at ? item.due_at.slice(0,16) : item.due_on ?? '', starts: item.starts_at ? item.starts_at.slice(0,16) : '', ends: item.ends_at ? item.ends_at.slice(0,16) : '', course_code: item.course_code ?? '', section: item.section ?? '', instructor: item.instructor ?? '', repeat_weekly: Boolean(item.recurrence_rule?.includes('FREQ=WEEKLY')), weekday: item.recurrence_rule?.match(/BYDAY=([A-Z]{2})/)?.[1] ?? 'MO', repeat_until: '' })
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!form.title.trim()) return
    setSaving(true); setError(''); setNotice('')
    try {
      const db = getSupabaseClient()
      const { data: { user } } = await db.auth.getUser()
      if (!user) throw new Error('Your session has expired. Please sign in again.')
      let table = tab
      let payload: Record<string, unknown> = { user_id: user.id, title: form.title.trim() }
      if (tab === 'courses') payload = { ...payload, course_code: form.course_code.trim() || null, section: form.section.trim() || null, instructor: form.instructor.trim() || null }
      if (tab === 'tasks') payload = { ...payload, description: form.description.trim() || null, course_id: form.course_id || null, priority: form.priority, due_on: form.due || null, status: 'open' }
      if (tab === 'assignments') payload = { ...payload, description: form.description.trim() || null, course_id: form.course_id || null, due_at: form.due ? new Date(form.due).toISOString() : null, due_timezone_id: Intl.DateTimeFormat().resolvedOptions().timeZone, status: 'not_started' }
      if (tab === 'calendar') {
        if (!form.starts || !form.ends || new Date(form.ends) <= new Date(form.starts)) throw new Error('Choose a valid start and end time.')
        payload = { ...payload, description: form.description.trim() || null, course_id: form.course_id || null, event_type: 'fixed_commitment', starts_at: new Date(form.starts).toISOString(), ends_at: new Date(form.ends).toISOString(), timezone_id: Intl.DateTimeFormat().resolvedOptions().timeZone, recurrence_rule: form.repeat_weekly ? 'FREQ=WEEKLY;BYDAY=' + form.weekday + (form.repeat_until ? ';UNTIL=' + form.repeat_until.replaceAll('-', '') + 'T235959Z' : '') : null }
      }
      const result = editing ? await db.from(table).update(payload).eq('id', editing) : await db.from(table).insert(payload)
      if (result.error) throw result.error
      setShowForm(false); setEditing(null); setForm(blank); setNotice(editing ? 'Changes saved.' : 'Added successfully.')
      await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save this item.') }
    finally { setSaving(false) }
  }
  async function remove(table: string, id: string) {
    if (!window.confirm('Delete this item? This cannot be undone.')) return
    try { const { error: dbError } = await getSupabaseClient().from(table).delete().eq('id', id); if (dbError) throw dbError; setNotice('Deleted.'); await load() }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not delete this item.') }
  }

  async function removeCourse(course: Course) {
    const label = [course.course_code, course.title, course.section ? 'Section ' + course.section : ''].filter(Boolean).join(' ')
    if (!window.confirm('Delete ' + label + '? This will also permanently delete all assignments, tasks, and calendar events linked to this course. This cannot be undone.')) return
    setSaving(true); setError(''); setNotice('')
    try {
      const db = getSupabaseClient()
      const { data: courseTasks, error: taskLookupError } = await db.from('tasks').select('id').eq('course_id', course.id)
      if (taskLookupError) throw taskLookupError
      const taskIds = (courseTasks ?? []).map(item => item.id)
      const { data: courseEvents, error: eventLookupError } = await db.from('calendar_events').select('id').eq('course_id', course.id)
      if (eventLookupError) throw eventLookupError
      const eventIds = (courseEvents ?? []).map(item => item.id)

      if (eventIds.length) {
        const { error } = await db.from('calendar_event_tasks').delete().in('calendar_event_id', eventIds)
        if (error) throw error
      }
      if (taskIds.length) {
        const { error } = await db.from('calendar_event_tasks').delete().in('task_id', taskIds)
        if (error) throw error
        const { error: dependencyError } = await db.from('task_dependencies').delete().or('task_id.in.(' + taskIds.join(',') + '),depends_on_task_id.in.(' + taskIds.join(',') + ')')
        if (dependencyError) throw dependencyError
      }
      if (eventIds.length) {
        const { error } = await db.from('calendar_events').delete().in('id', eventIds)
        if (error) throw error
      }
      const { error: assignmentsError } = await db.from('assignments').delete().eq('course_id', course.id)
      if (assignmentsError) throw assignmentsError
      const { error: tasksError } = await db.from('tasks').delete().eq('course_id', course.id)
      if (tasksError) throw tasksError
      const { error: courseError } = await db.from('courses').delete().eq('id', course.id)
      if (courseError) throw courseError
      setNotice('Course and its linked assignments, tasks, and calendar events were deleted.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the course and its linked records.')
    } finally {
      setSaving(false)
    }
  }
  async function addTaskToCalendar(task: Task) {
    if (!task.due_on) return
    setError(''); setNotice('')
    try {
      const db = getSupabaseClient()
      const { data: { user } } = await db.auth.getUser()
      if (!user) throw new Error('Your session has expired. Please sign in again.')
      const next = new Date(task.due_on + 'T12:00:00')
      next.setDate(next.getDate() + 1)
      const endDate = next.getFullYear() + '-' + String(next.getMonth()+1).padStart(2,'0') + '-' + String(next.getDate()).padStart(2,'0')
      const { data: event, error: eventError } = await db.from('calendar_events').insert({ user_id:user.id, title:'Deadline: ' + task.title, description:task.description, event_type:'flexible_session', starts_at:null, ends_at:null, start_date:task.due_on, end_date_exclusive:endDate, timezone_id:Intl.DateTimeFormat().resolvedOptions().timeZone, source_kind:'student', created_by_kind:'student', last_modified_by_kind:'student', course_id:task.course_id }).select('id').single()
      if (eventError) throw eventError
      const { error: linkError } = await db.from('calendar_event_tasks').insert({ user_id:user.id, calendar_event_id:event.id, task_id:task.id })
      if (linkError) throw linkError
      setNotice('Task deadline added to your calendar.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not add this deadline to your calendar.') }
  }
  async function complete(task: Task) {
    const next = task.status === 'completed' ? 'open' : 'completed'
    const { error: dbError } = await getSupabaseClient().from('tasks').update({ status: next }).eq('id', task.id)
    if (dbError) setError(dbError.message); else await load()
  }
  const tabItems = [{ id: 'tasks' as const, label: 'Tasks', icon: ListTodo }, { id: 'assignments' as const, label: 'Assignments', icon: Check }, { id: 'calendar' as const, label: 'Calendar', icon: CalendarDays }, { id: 'courses' as const, label: 'Courses', icon: GraduationCap }]
  const title = tabItems.find(item => item.id === tab)?.label ?? 'Workspace'
  const rows: any[] = tab === 'tasks' ? tasks : tab === 'assignments' ? assignments : tab === 'calendar' ? events : courses
  const table = tab === 'tasks' ? 'tasks' : tab === 'assignments' ? 'assignments' : tab === 'calendar' ? 'calendar_events' : 'courses'
  const dateLabel = (item: any) => item.due_at ? new Date(item.due_at).toLocaleString() : item.due_on ? new Date(item.due_on + 'T12:00:00').toLocaleDateString() : item.starts_at ? new Date(item.starts_at).toLocaleString() + (item.recurrence_rule ? ' · Weekly' : '') : item.start_date ?? ''
  return <section className="page-section academic-workspace">
    <div className="eyebrow">YOUR ACADEMIC CONTEXT</div><h1>{title}</h1><p className="muted">Your work, saved to your private LEON workspace.</p>
    <div className="academic-tabs">{tabItems.map(item => <button key={item.id} className={tab === item.id ? 'selected' : ''} onClick={() => { setTab(item.id); setShowForm(false); setShowImporter(false); setError(''); setNotice('') }}><item.icon size={15}/>{item.label}</button>)}</div>
    <div className="academic-toolbar"><span>{rows.length} {title.toLowerCase()}</span><div className="academic-toolbar-actions">{tab === 'courses' && <button className="academic-add" onClick={() => { setShowImporter(true); setShowForm(false); setError(''); setNotice('') }}><Plus size={15}/> Import outline</button>}<button className="academic-add" onClick={startCreate}><Plus size={15}/> Add {tab === 'tasks' ? 'task' : tab === 'assignments' ? 'assignment' : tab === 'calendar' ? 'event' : 'course'}</button></div></div>
    {showImporter && <CourseOutlineImporter onClose={() => setShowImporter(false)} onComplete={() => { setShowImporter(false); setNotice('Course outline imported. Your course records have been added.'); void load() }}/ >}
    {error && <p className="academic-error" role="alert">{error}</p>}{notice && <p className="academic-notice" role="status">{notice}</p>}
    {showForm && <form className="academic-form" onSubmit={save}>
      <div className="academic-form-head"><strong>{editing ? 'Edit' : 'New'} {title.slice(0,-1)}</strong><button type="button" onClick={() => setShowForm(false)} aria-label="Close form"><X size={17}/></button></div>
      <label>Title<input required autoFocus value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Give it a clear name"/></label>
      {tab === 'courses' ? <><label>Course code<input value={form.course_code} onChange={e => setForm({ ...form, course_code: e.target.value })} placeholder="e.g. CS 135"/></label><label>Section<input value={form.section} onChange={e => setForm({ ...form, section: e.target.value })}/></label><label>Instructor<input value={form.instructor} onChange={e => setForm({ ...form, instructor: e.target.value })}/></label></> : <>
        <label>Description<textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} rows={2}/></label>
        <label>Course<select value={form.course_id} onChange={e => setForm({ ...form, course_id: e.target.value })}><option value="">No course</option>{courses.map(c => <option key={c.id} value={c.id}>{c.course_code ? c.course_code + ' · ' : ''}{c.title}</option>)}</select></label>
        {tab === 'tasks' && <><label>Due date<input type="date" value={form.due} onChange={e => setForm({ ...form, due: e.target.value })}/></label><label>Priority<select value={form.priority} onChange={e => setForm({ ...form, priority: e.target.value })}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></label></>}
        {tab === 'assignments' && <label>Due date and time<input type="datetime-local" value={form.due} onChange={e => setForm({ ...form, due: e.target.value })}/></label>}
        {tab === 'calendar' && <><label>Starts<input required type="datetime-local" value={form.starts} onChange={e => setForm({ ...form, starts: e.target.value })}/></label><label>Ends<input required type="datetime-local" value={form.ends} onChange={e => setForm({ ...form, ends: e.target.value })}/></label><label className="academic-inline-check"><input type="checkbox" checked={form.repeat_weekly} onChange={e => setForm({ ...form, repeat_weekly: e.target.checked })}/> Repeat weekly</label>{form.repeat_weekly && <><label>Day of week<select value={form.weekday} onChange={e => setForm({ ...form, weekday: e.target.value })}><option value="MO">Monday</option><option value="TU">Tuesday</option><option value="WE">Wednesday</option><option value="TH">Thursday</option><option value="FR">Friday</option><option value="SA">Saturday</option><option value="SU">Sunday</option></select></label><label>Repeat until (optional)<input type="date" value={form.repeat_until} onChange={e => setForm({ ...form, repeat_until: e.target.value })}/></label></>}</>}
      </>}
      <button className="academic-save" disabled={saving}>{saving ? <LoaderCircle className="thinking-spinner" size={15}/> : <Check size={15}/>} {saving ? 'Saving…' : 'Save'}</button>
    </form>}
    {loading ? <div className="academic-loading"><LoaderCircle className="thinking-spinner"/> Loading your data…</div> : rows.length === 0 ? <div className="empty-panel"><CalendarDays size={25}/><h2>No {title.toLowerCase()} yet</h2><p>Add your first {title.slice(0,-1).toLowerCase()} to start building your academic workspace.</p></div> : <div className="academic-list">{rows.map(item => <article className="academic-row" key={item.id}>
      {tab === 'tasks' && <button className={'task-check ' + (item.status === 'completed' ? 'checked' : '')} onClick={() => void complete(item)} aria-label="Toggle completion">{item.status === 'completed' && <Check size={12}/>}</button>}
      <div className="academic-row-main"><strong className={item.status === 'completed' ? 'completed-text' : ''}>{item.course_code ? item.course_code + ' · ' : ''}{item.title}</strong><small>{tab === 'courses' ? [item.section && 'Section ' + item.section, item.instructor].filter(Boolean).join(' · ') || 'Course' : [courses.find(c => c.id === item.course_id)?.course_code, dateLabel(item), item.priority && 'Priority: ' + item.priority, item.status?.replace('_',' ')].filter(Boolean).join(' · ')}</small>{item.description && <p>{item.description}</p>}</div>
      {tab === 'tasks' && item.due_on && <button className="academic-calendar-action" onClick={() => void addTaskToCalendar(item)} title="Add deadline to calendar"><CalendarDays size={14}/> Calendar</button>}{tab === 'assignments' && <button className="academic-calendar-action" onClick={() => setProgressAssignment(item as Assignment)} title="Manage assignment progress"><ClipboardCheck size={14}/> Progress</button>}<button className="academic-icon-action" onClick={() => startEdit(item)} aria-label="Edit"><Pencil size={15}/></button><button className="academic-icon-action danger" onClick={() => tab === 'courses' ? void removeCourse(item as Course) : void remove(table,item.id)} aria-label={tab === 'courses' ? 'Delete course and all linked records' : 'Delete'} disabled={saving}><Trash2 size={15}/></button>
    </article>)}</div>}
    {progressAssignment && <AssignmentProgressPanel assignment={progressAssignment} onClose={() => setProgressAssignment(null)} />}
  </section>
}
