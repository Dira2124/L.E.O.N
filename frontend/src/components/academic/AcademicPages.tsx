import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { BookOpen, Check, ClipboardList, Pencil, Plus, Trash2, X } from 'lucide-react'
import { getSupabaseClient } from '../../lib/supabase'

const db = getSupabaseClient()
type Course = { id:string; title:string; course_code:string|null; section:string|null; instructor:string|null }
type Assignment = { id:string; title:string; description:string|null; course_id:string|null; due_at:string|null; due_on:string|null; status:string }
type Task = { id:string; title:string; description:string|null; course_id:string|null; assignment_id:string|null; status:string; priority:string }
type Mode = 'tasks'|'assignments'

const inputClass = 'academic-input'
const dateValue = (value:string|null) => { if(!value)return ''; const date=new Date(value); return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16) }

export function TasksPage({userId}:{userId:string}) {
  const [mode,setMode]=useState<Mode>('tasks')
  const [tasks,setTasks]=useState<Task[]>([])
  const [assignments,setAssignments]=useState<Assignment[]>([])
  const [courses,setCourses]=useState<Course[]>([])
  const [busy,setBusy]=useState(true)
  const [error,setError]=useState('')
  const [saving,setSaving]=useState(false)
  const [editing,setEditing]=useState<string|null>(null)
  const [formOpen,setFormOpen]=useState(false)
  const [form,setForm]=useState({title:'',description:'',course_id:'',assignment_id:'',priority:'normal',status:'open',due_at:'',due_on:''})

  const load=useCallback(async()=>{
    setBusy(true);setError('')
    const [t,a,c]=await Promise.all([
      db.from('tasks').select('id,title,description,course_id,assignment_id,status,priority').eq('user_id',userId).order('created_at',{ascending:false}),
      db.from('assignments').select('id,title,description,course_id,due_at,due_on,status').eq('user_id',userId).order('due_at',{ascending:true}),
      db.from('courses').select('id,title,course_code,section,instructor').eq('user_id',userId).order('title')
    ])
    const failure=t.error||a.error||c.error
    if(failure)setError('Could not load your academic data. '+failure.message)
    else {setTasks((t.data||[]) as Task[]);setAssignments((a.data||[]) as Assignment[]);setCourses((c.data||[]) as Course[])}
    setBusy(false)
  },[userId])
  useEffect(()=>{void load()},[load])

  const openNew=()=>{setEditing(null);setForm({title:'',description:'',course_id:'',assignment_id:'',priority:'normal',status:'open',due_at:'',due_on:''});setError('');setFormOpen(true)}
  const openEdit=(item:Task|Assignment)=>{
    setEditing(item.id)
    if('priority' in item)setForm({title:item.title,description:item.description||'',course_id:item.course_id||'',assignment_id:item.assignment_id||'',priority:item.priority,status:item.status,due_at:'',due_on:''})
    else setForm({title:item.title,description:item.description||'',course_id:item.course_id||'',assignment_id:'',priority:'normal',status:item.status,due_at:dateValue(item.due_at),due_on:item.due_on||''})
    setError('');setFormOpen(true)
  }
  async function save(event:FormEvent){
    event.preventDefault();setSaving(true);setError('')
    const title=form.title.trim()
    if(!title){setError('Add a title before saving.');setSaving(false);return}
    let result: { error: { message: string } | null }
    if(mode==='tasks'){
      const values={user_id:userId,title,description:form.description.trim()||null,course_id:form.course_id||null,assignment_id:form.assignment_id||null,priority:form.priority,status:form.status}
      result=editing?await db.from('tasks').update(values).eq('id',editing).eq('user_id',userId):await db.from('tasks').insert(values)
    }else{
      if(form.due_at&&form.due_on){setError('Choose a timed deadline or an all-day deadline, not both.');setSaving(false);return}
      const values={user_id:userId,title,description:form.description.trim()||null,course_id:form.course_id||null,status:form.status,due_at:form.due_at?new Date(form.due_at).toISOString():null,due_on:form.due_on||null,due_timezone_id:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'}
      result=editing?await db.from('assignments').update(values).eq('id',editing).eq('user_id',userId):await db.from('assignments').insert(values)
    }
    if(result.error)setError('Could not save: '+result.error.message)
    else {setFormOpen(false);await load()}
    setSaving(false)
  }
  async function remove(id:string){
    if(!window.confirm('Delete this item?'))return
    const table=mode==='tasks'?'tasks':'assignments'
    const {error:e}=await db.from(table).delete().eq('id',id).eq('user_id',userId)
    if(e)setError('Could not delete item: '+e.message);else await load()
  }
  async function toggleTask(task:Task){
    const status=task.status==='completed'?'open':'completed'
    const {error:e}=await db.from('tasks').update({status}).eq('id',task.id).eq('user_id',userId)
    if(e)setError('Could not update task: '+e.message);else setTasks(items=>items.map(x=>x.id===task.id?{...x,status}:x))
  }
  const courseName=(id:string|null)=>courses.find(c=>c.id===id)?.course_code||courses.find(c=>c.id===id)?.title||'No course'
  const dueLabel=(a:Assignment)=>a.due_at?new Date(a.due_at).toLocaleString():a.due_on?new Date(a.due_on+'T12:00:00').toLocaleDateString():'No deadline'

  return <section className="page-section academic-page">
    <div className="academic-heading"><div><div className="eyebrow">YOUR WORK, IN ONE PLACE</div><h1>My tasks</h1><p className="muted">Keep track of what needs doing and when it is due.</p></div><button className="calendar-primary" onClick={openNew}><Plus size={16}/> {mode==='tasks'?'New task':'New assignment'}</button></div>
    <div className="academic-tabs"><button className={mode==='tasks'?'selected':''} onClick={()=>{setMode('tasks');setFormOpen(false);setEditing(null)}}><ClipboardList size={15}/> Tasks <span>{tasks.length}</span></button><button className={mode==='assignments'?'selected':''} onClick={()=>{setMode('assignments');setFormOpen(false);setEditing(null)}}><BookOpen size={15}/> Assignments <span>{assignments.length}</span></button></div>
    {error&&<p className="calendar-alert" role="alert">{error}</p>}
    {formOpen&&<form className="academic-form panel" onSubmit={save}>
      <div className="academic-form-heading"><h2>{editing?'Edit':'Create'} {mode==='tasks'?'task':'assignment'}</h2><button type="button" className="icon-button" onClick={()=>setFormOpen(false)} aria-label="Close form"><X size={17}/></button></div>
      <label>Title<input className={inputClass} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} required maxLength={180}/></label>
      <label>Description<textarea className={inputClass} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} rows={2}/></label>
      <label>Course<select className={inputClass} value={form.course_id} onChange={e=>setForm({...form,course_id:e.target.value})}><option value="">No course</option>{courses.map(c=><option key={c.id} value={c.id}>{c.course_code?c.course_code+' — ':''}{c.title}</option>)}</select></label>
      {mode==='tasks'?<>
        <label>Linked assignment<select className={inputClass} value={form.assignment_id} onChange={e=>setForm({...form,assignment_id:e.target.value})}><option value="">None</option>{assignments.map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
        <div className="academic-form-grid"><label>Priority<select className={inputClass} value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></label><label>Status<select className={inputClass} value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="open">Open</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select></label></div>
      </>:<>
        <div className="academic-form-grid"><label>Timed deadline<input className={inputClass} type="datetime-local" value={form.due_at} onChange={e=>setForm({...form,due_at:e.target.value,due_on:''})}/></label><label>All-day deadline<input className={inputClass} type="date" value={form.due_on} onChange={e=>setForm({...form,due_on:e.target.value,due_at:''})}/></label></div>
        <label>Status<select className={inputClass} value={form.status} onChange={e=>setForm({...form,status:e.target.value})}><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="submitted">Submitted</option><option value="graded">Graded</option><option value="cancelled">Cancelled</option></select></label>
      </>}
      <div className="academic-form-actions"><button type="button" className="text-button" onClick={()=>setFormOpen(false)}>Cancel</button><button className="calendar-primary" disabled={saving}>{saving?'Saving…':'Save'}</button></div>
    </form>}
    {busy?<p className="calendar-empty">Loading your academic data…</p>:mode==='tasks'?<div className="panel academic-list">{tasks.length===0?<div className="empty-panel"><ClipboardList size={25}/><h2>No tasks yet.</h2><p>Add a task and LEON can help you organize the work ahead.</p></div>:tasks.map(t=><article className={'academic-row '+(t.status==='completed'?'academic-done':'')} key={t.id}><button className={'task-check '+(t.status==='completed'?'checked':'')} onClick={()=>void toggleTask(t)} aria-label="Toggle task completion">{t.status==='completed'&&<Check size={12}/>}</button><div className="academic-row-main"><strong>{t.title}</strong><small>{courseName(t.course_id)} · {t.status.replace('_',' ')}</small>{t.description&&<p>{t.description}</p>}</div><span className={'priority '+t.priority}>{t.priority}</span><button className="icon-button" onClick={()=>openEdit(t)} aria-label="Edit task"><Pencil size={15}/></button><button className="icon-button" onClick={()=>void remove(t.id)} aria-label="Delete task"><Trash2 size={15}/></button></article>)}</div>:<div className="panel academic-list">{assignments.length===0?<div className="empty-panel"><BookOpen size={25}/><h2>No assignments yet.</h2><p>Add assignment deadlines to keep your academic calendar up to date.</p></div>:assignments.map(a=><article className="academic-row" key={a.id}><div className="academic-row-main"><strong>{a.title}</strong><small>{courseName(a.course_id)} · Due {dueLabel(a)} · {a.status.replace('_',' ')}</small>{a.description&&<p>{a.description}</p>}</div><button className="icon-button" onClick={()=>openEdit(a)} aria-label="Edit assignment"><Pencil size={15}/></button><button className="icon-button" onClick={()=>void remove(a.id)} aria-label="Delete assignment"><Trash2 size={15}/></button></article>)}</div>}
  </section>
}

export function CoursesPage({userId}:{userId:string}) {
  const [courses,setCourses]=useState<Course[]>([])
  const [busy,setBusy]=useState(true)
  const [error,setError]=useState('')
  const [saving,setSaving]=useState(false)
  const [editing,setEditing]=useState<string|null>(null)
  const [open,setOpen]=useState(false)
  const [form,setForm]=useState({title:'',course_code:'',section:'',instructor:''})
  const load=useCallback(async()=>{
    setBusy(true);setError('')
    const {data,error:e}=await db.from('courses').select('id,title,course_code,section,instructor').eq('user_id',userId).order('title')
    if(e)setError('Could not load courses: '+e.message);else setCourses((data||[]) as Course[])
    setBusy(false)
  },[userId])
  useEffect(()=>{void load()},[load])
  const begin=(c?:Course)=>{setEditing(c?.id||null);setForm({title:c?.title||'',course_code:c?.course_code||'',section:c?.section||'',instructor:c?.instructor||''});setError('');setOpen(true)}
  async function save(e:FormEvent){e.preventDefault();setSaving(true);setError('')
    const values={user_id:userId,title:form.title.trim(),course_code:form.course_code.trim()||null,section:form.section.trim()||null,instructor:form.instructor.trim()||null}
    const result=editing?await db.from('courses').update(values).eq('id',editing).eq('user_id',userId):await db.from('courses').insert(values)
    if(result.error)setError('Could not save course: '+result.error.message);else{setOpen(false);await load()}
    setSaving(false)
  }
  async function remove(id:string){if(!window.confirm('Delete this course? Courses linked to tasks or assignments cannot be deleted.'))return
    const {error:e}=await db.from('courses').delete().eq('id',id).eq('user_id',userId)
    if(e)setError('Could not delete course. Remove or reassign its linked tasks and assignments first. '+e.message);else await load()
  }
  return <section className="page-section academic-page">
    <div className="academic-heading"><div><div className="eyebrow">YOUR ACADEMIC CONTEXT</div><h1>Courses</h1><p className="muted">Build the course list that LEON can organize your work around.</p></div><button className="calendar-primary" onClick={()=>begin()}><Plus size={16}/> Add course</button></div>
    {error&&<p className="calendar-alert" role="alert">{error}</p>}
    {open&&<form className="academic-form panel" onSubmit={save}><div className="academic-form-heading"><h2>{editing?'Edit':'Add'} course</h2><button type="button" className="icon-button" onClick={()=>setOpen(false)} aria-label="Close form"><X size={17}/></button></div>
      <label>Course name<input className={inputClass} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} required maxLength={160}/></label>
      <div className="academic-form-grid"><label>Course code<input className={inputClass} value={form.course_code} onChange={e=>setForm({...form,course_code:e.target.value})} placeholder="e.g. CS 135"/></label><label>Section<input className={inputClass} value={form.section} onChange={e=>setForm({...form,section:e.target.value})} placeholder="e.g. 001"/></label></div>
      <label>Instructor<input className={inputClass} value={form.instructor} onChange={e=>setForm({...form,instructor:e.target.value})}/></label>
      <div className="academic-form-actions"><button type="button" className="text-button" onClick={()=>setOpen(false)}>Cancel</button><button className="calendar-primary" disabled={saving}>{saving?'Saving…':'Save course'}</button></div>
    </form>}
    {busy?<p className="calendar-empty">Loading courses…</p>:<div className="course-grid">{courses.length===0?<div className="empty-panel"><BookOpen size={25}/><h2>No courses added.</h2><p>Add your current courses to connect tasks and assignments to each class.</p></div>:courses.map(c=><article className="panel course-card" key={c.id}><div className="course-card-icon"><BookOpen size={19}/></div><div className="course-card-copy"><small>{c.course_code||'COURSE'}{c.section?' · '+c.section:''}</small><h2>{c.title}</h2><p>{c.instructor||'Instructor not set'}</p></div><div className="course-card-actions"><button className="icon-button" onClick={()=>begin(c)} aria-label="Edit course"><Pencil size={15}/></button><button className="icon-button" onClick={()=>void remove(c.id)} aria-label="Delete course"><Trash2 size={15}/></button></div></article>)}</div>}
  </section>
}
