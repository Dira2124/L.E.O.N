import { useCallback, useEffect, useState } from 'react'
import { CalendarDays, Check, Clock3, ListTodo, Plus, RefreshCw } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'

type Task = { id:string; title:string; status:string; priority:string; due_on:string|null; course_id:string|null }
type Event = { id:string; title:string; starts_at:string|null; start_date:string|null; ends_at:string|null }
type Course = { id:string; course_code:string|null; title:string }

export function DashboardFocus({ onOpenTasks, onOpenCalendar }: { onOpenTasks:()=>void; onOpenCalendar:()=>void }) {
  const [tasks,setTasks]=useState<Task[]>([])
  const [events,setEvents]=useState<Event[]>([])
  const [courses,setCourses]=useState<Course[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const load=useCallback(async()=>{
    setLoading(true);setError('')
    try{
      const db=getSupabaseClient()
      const [t,e,c]=await Promise.all([
        db.from('tasks').select('id,title,status,priority,due_on,course_id').neq('status','completed').order('due_on',{ascending:true,nullsFirst:false}).limit(5),
        db.from('calendar_events').select('id,title,starts_at,start_date,ends_at').order('starts_at',{ascending:true,nullsFirst:false}).limit(20),
        db.from('courses').select('id,course_code,title')
      ])
      for(const result of [t,e,c]) if(result.error) throw result.error
      setTasks(t.data??[]);setEvents(e.data??[]);setCourses(c.data??[])
    }catch(err){setError(err instanceof Error?err.message:'Could not load your schedule.')}
    finally{setLoading(false)}
  },[])
  useEffect(()=>{void load()},[load])
  async function complete(id:string){
    const {error}=await getSupabaseClient().from('tasks').update({status:'completed'}).eq('id',id)
    if(error){setError(error.message);return}
    await load()
  }
  const today=new Date();const day=today.toLocaleDateString('en-CA')
  const upcoming=events.filter(e=>(e.start_date??e.starts_at?.slice(0,10)??'')>=day).slice(0,4)
  const courseName=(id:string|null)=>{const c=courses.find(x=>x.id===id);return c?(c.course_code??c.title):'Personal'}
  const dateLabel=(value:string|null)=>value?new Date(value+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'}):'No due date'
  return <aside className="dashboard-focus">
    <div className="focus-panel-heading"><div><span className="focus-kicker">YOUR ACADEMIC DAY</span><h2>In focus</h2></div><button className="focus-icon-button" onClick={()=>void load()} aria-label="Refresh schedule"><RefreshCw size={15}/></button></div>
    {error&&<p className="focus-error">{error}</p>}
    <section className="focus-section"><div className="focus-section-title"><span><ListTodo size={15}/> My tasks</span><button onClick={onOpenTasks}>View all</button></div>
      {loading?<p className="focus-empty">Loading your tasks…</p>:tasks.length===0?<p className="focus-empty">You're all caught up. No open tasks.</p>:<div className="focus-task-list">{tasks.map(task=><article className="focus-task" key={task.id}><button onClick={()=>void complete(task.id)} aria-label={'Complete '+task.title}><Check size={13}/></button><div><strong>{task.title}</strong><small>{courseName(task.course_id)} · {dateLabel(task.due_on)}</small></div><span className={'focus-priority '+task.priority}>{task.priority}</span></article>)}</div>}
      <button className="focus-add-button" onClick={onOpenTasks}><Plus size={14}/> Manage tasks</button>
    </section>
    <section className="focus-section"><div className="focus-section-title"><span><CalendarDays size={15}/> Upcoming</span><button onClick={onOpenCalendar}>Calendar</button></div>
      {loading?<p className="focus-empty">Loading your schedule…</p>:upcoming.length===0?<p className="focus-empty">Nothing scheduled yet.</p>:<div className="focus-event-list">{upcoming.map(event=><article className="focus-event" key={event.id}><span className="focus-event-date">{dateLabel(event.start_date??event.starts_at?.slice(0,10)??null)}</span><div><strong>{event.title}</strong><small><Clock3 size={11}/>{event.starts_at?new Date(event.starts_at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'All day'}</small></div></article>)}</div>}
    </section>
    <p className="focus-privacy">Your schedule and tasks are private to your account.</p>
  </aside>
}
