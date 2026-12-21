import { useState } from 'react'
import { FileUp, LoaderCircle, X } from 'lucide-react'
import { extractCourseOutline, type CourseOutlineDraft } from '../lib/courseOutline'
import { getSupabaseClient } from '../lib/supabase'

export function CourseOutlineImporter({ onComplete, onClose }: { onComplete: () => void; onClose: () => void }) {
  const [draft, setDraft] = useState<CourseOutlineDraft | null>(null)
  const [title, setTitle] = useState('')
  const [code, setCode] = useState('')
  const [section, setSection] = useState('')
  const [instructor, setInstructor] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function analyse(file?: File) {
    if (!file) return
    setBusy(true); setError('')
    try {
      const { data: { session } } = await getSupabaseClient().auth.getSession()
      if (!session?.access_token) throw new Error('Your session has expired. Please sign in again.')
      const result = await extractCourseOutline(file, session.access_token)
      setDraft(result)
      setTitle(result.course.title || '')
      setCode(result.course.course_code || '')
      setSection(result.course.section || '')
      setInstructor(result.course.instructor || '')
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not analyse this outline.') }
    finally { setBusy(false) }
  }

  async function approve() {
    if (!draft || !title.trim()) return
    setBusy(true); setError('')
    try {
      const db = getSupabaseClient()
      const { data: { user } } = await db.auth.getUser()
      if (!user) throw new Error('Your session has expired. Please sign in again.')
      const { data: course, error: courseError } = await db.from('courses').insert({
        user_id: user.id, title: title.trim(), course_code: code.trim() || null,
        section: section.trim() || null, instructor: instructor.trim() || null,
      }).select('id').single()
      if (courseError || !course) throw courseError || new Error('Could not create the course.')
      const courseId = course.id as string
      for (const item of [...draft.assignments, ...draft.exams]) {
        const { error: saveError } = await db.from('assignments').insert({
          user_id: user.id, course_id: courseId, title: item.title,
          description: item.description, due_on: item.due_on,
          status: 'not_started', source_kind: 'leon_ai',
        })
        if (saveError) throw saveError
      }
      for (const item of draft.readings) {
        const { error: saveError } = await db.from('tasks').insert({
          user_id: user.id, course_id: courseId, title: item.title,
          description: item.description, due_on: item.due_on,
          status: 'open', priority: 'normal',
        })
        if (saveError) throw saveError
      }
      for (const item of draft.study_plan ?? []) {
        const { error: saveError } = await db.from('tasks').insert({
          user_id: user.id, course_id: courseId, title: item.title,
          description: item.description, due_on: item.due_on,
          status: 'open', priority: 'normal',
        })
        if (saveError) throw saveError
      }
      const days: Record<string, string> = { Monday: 'MO', Tuesday: 'TU', Wednesday: 'WE', Thursday: 'TH', Friday: 'FR', Saturday: 'SA', Sunday: 'SU' }
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      for (const meeting of draft.class_meetings.filter(item => !item.section || item.section === section)) {
        if (!meeting.weekday || !meeting.start_time || !meeting.end_time || !meeting.start_date) continue
        const start = new Date(meeting.start_date + 'T' + meeting.start_time + ':00')
        const end = new Date(meeting.start_date + 'T' + meeting.end_time + ':00')
        if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) continue
        const until = meeting.end_date ? ';UNTIL=' + meeting.end_date.replace(/-/g, '') + 'T235959Z' : ''
        const { error: saveError } = await db.from('calendar_events').insert({
          user_id: user.id, course_id: courseId, title: meeting.title || title.trim(),
          description: [meeting.description, meeting.location].filter(Boolean).join(' · ') || null,
          event_type: 'fixed_commitment', starts_at: start.toISOString(), ends_at: end.toISOString(),
          timezone_id: timezone, recurrence_rule: 'FREQ=WEEKLY;BYDAY=' + days[meeting.weekday] + until,
          source_kind: 'leon_ai', created_by_kind: 'leon_ai', last_modified_by_kind: 'leon_ai',
        })
        if (saveError) throw saveError
      }
      onComplete()
    } catch (err) { setError(err instanceof Error ? err.message : 'The import could not be completed.') }
    finally { setBusy(false) }
  }

  const selectedMeetings = draft?.class_meetings.filter(item => !item.section || item.section === section) ?? []

  return <section className="course-import-panel">
    <div className="academic-form-head"><strong>Import course outline</strong><button type="button" onClick={onClose} aria-label="Close importer"><X size={17}/></button></div>
    <p className="muted">Upload a PDF, Word document, or text file. LEON will extract the information for your review. Nothing is saved until you approve.</p>
    <label className="outline-upload"><FileUp size={16}/>{busy ? 'Working…' : 'Choose course outline'}<input type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" disabled={busy} onChange={event => void analyse(event.target.files?.[0])}/></label>
    {error && <p className="academic-error" role="alert">{error}</p>}
    {draft && <>
      <div className="outline-review-heading"><strong>Review extracted information</strong><span>{draft.assignments.length + draft.exams.length} assessments · {draft.readings.length} readings · {(draft.study_plan ?? []).length} study milestones · {selectedMeetings.length} meetings for selected section</span></div>
      <label>Course title<input value={title} onChange={event => setTitle(event.target.value)}/></label>
      <label>Course code<input value={code} onChange={event => setCode(event.target.value)}/></label>
      <label>Section
        {draft.course.sections.length > 0
          ? <select value={section} onChange={event => setSection(event.target.value)}>{draft.course.sections.map(value => <option key={value} value={value}>{value}</option>)}</select>
          : <input value={section} onChange={event => setSection(event.target.value)}/>}
      </label>
      <label>Instructor<input value={instructor} onChange={event => setInstructor(event.target.value)}/></label>
      <div className="outline-review-list">
        {([['Assignments', draft.assignments], ['Exams', draft.exams], ['Readings', draft.readings], ['Study plan', draft.study_plan ?? []], ['Class meetings', selectedMeetings]] as const).map(([label, items]) => <div key={label}><strong>{label} ({items.length})</strong>{items.map((item, index) => <p key={index}>{item.title || title}<small>{'due_on' in item ? item.due_on || item.description || 'No date extracted' : [item.weekday, item.start_time && item.end_time ? item.start_time + ' to ' + item.end_time : '', item.location].filter(Boolean).join(' · ') || 'Schedule needs review'}</small></p>)}</div>)}
      </div>
      {draft.uncertainties.length > 0 && <div className="outline-uncertainties"><strong>Needs your attention</strong>{draft.uncertainties.map((item, index) => <p key={index}>{item}</p>)}</div>}
      <button className="academic-save" disabled={busy || !title.trim()} onClick={() => void approve()}>{busy ? <LoaderCircle className="thinking-spinner" size={15}/> : null} Approve and import course</button>
    </>}
  </section>
}
