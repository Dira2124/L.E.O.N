import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarDays, Check, Clock3, ListTodo, Plus, RefreshCw, Gauge } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'

type Task = { id:string; title:string; status:string; priority:string; due_on:string|null; course_id:string|null }
type Assignment = { id:string; title:string; status:string; due_at:string|null; due_on:string|null; course_id:string|null }
type ChecklistItem = { assignment_id:string; is_completed:boolean }
type Event = { id:string; title:string; starts_at:string|null; start_date:string|null; ends_at:string|null }
type Course = { id:string; course_code:string|null; title:string }
type WorkItem = { id:string; title:string; kind:'Task'|'Assignment'; priority:string; due:string|null; course_id:string|null; remaining:number; score:number; reason:string }

function dateOnly(value:string, now:Date):number {
  const target=new Date(value+'T00:00:00')
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate())
  return Math.round((target.getTime()-today.getTime())/86400000)
}

export function scoreWorkItem(item:Omit<WorkItem,'score'|'reason'>, now:Date):WorkItem {
  const days=item.due?dateOnly(item.due,now):null
  const deadlineScore=days===null?15:days<0?100:days===0?90:days<=2?80:days<=6?65:days<=13?45:25
  const priorityScore=item.priority==='high'?12:item.priority==='normal'?6:0
  const remainingScore=Math.round(Math.max(0,Math.min(1,item.remaining))*10)
  const score=Math.min(100,deadlineScore+priorityScore+remainingScore)
  const reason=days===null?'No due date':days<0?'Overdue by '+Math.abs(days)+' day'+(Math.abs(days)===1?'':'s'):days===0?'Due today':days===1?'Due tomorrow':'Due in '+days+' days'
  return {...item,score,reason}
}

export function DashboardFocus({ onOpenTasks, onOpenCalendar }: { onOpenTasks:()=>void; onOpenCalendar:()=>void }) {
  const [tasks,setTasks]=useState<Task[]>([])
  const [assignments,setAssignments]=useState<Assignment[]>([])
  const [checklist,setChecklist]=useState<ChecklistItem[]>([])
  const [events,setEvents]=useState<Event[]>([])
  const [courses,setCourses]=useState<Course[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const load=useCallback(async()=>{
    setLoading(true);setError('')
    try{
      const db=getSupabaseClient()
      const [t,a,p,e,c]=await Promise.all([
        db.from('tasks').select('id,title,status,priority,due_on,course_id').neq('status','completed').neq('status','cancelled'),
        db.from('assignments').select('id,title,status,due_at,due_on,course_id').not('status','in','(submitted,graded,cancelled)'),
        db.from('assignment_checklist_items').select('assignment_id,is_completed'),
        db.from('calendar_events').select('id,title,starts_at,start_date,ends_at').order('starts_at',{ascending:true,nullsFirst:false}).limit(20),
        db.from('courses').select('id,course_code,title')
      ])
      for(const result of [t,a,p,e,c]) if(result.error) throw result.error
      setTasks(t.data??[]);setAssignments(a.data??[]);setChecklist(p.data??[]);setEvents(e.data??[]);setCourses(c.data??[])
    }catch(err){setError(err instanceof Error?err.message:'Could not load your schedule.')}
    finally{setLoading(false)}
  },[])
  useEffect(()=>{void load()},[load])
  async function complete(id:string){
    const {error}=await getSupabaseClient().from('tasks').update({status:'completed'}).eq('id',id)
    if(error){setError(error.message);return}
    await load()
  }
  const now=new Date()
  const day=now.toLocaleDateString('en-CA')
  const upcoming=events.filter(e=>(e.start_date??e.starts_at?.slice(0,10)??'')>=day).slice(0,4)
  const courseName=(id:string|null)=>{const c=courses.find(x=>x.id===id);return c?(c.course_code??c.title):'Personal'}
  const dateLabel=(value:string|null)=>value?new Date(value+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'}):'No due date'
  const workload=useMemo(()=>{
    const taskItems=tasks.map(task=>scoreWorkItem({id:task.id,title:task.title,kind:'Task' as const,priority:task.priority,due:task.due_on,course_id:task.course_id,remaining:1},now))
    const assignmentItems=assignments.map(assignment=>{
      const items=checklist.filter(item=>item.assignment_id===assignment.id)
      const remaining=items.length?items.filter(item=>!item.is_completed).length/items.length:1
      const due=assignment.due_at?new Date(assignment.due_at).toLocaleDateString('en-CA'):assignment.due_on
      return scoreWorkItem({id:assignment.id,title:assignment.title,kind:'Assignment' as const,priority:'normal',due,course_id:assignment.course_id,remaining},now)
    })
    return [...taskItems,...assignmentItems].sort((a,b)=>b.score-a.score||((a.due??'9999').localeCompare(b.due??'9999'))).slice(0,4)
  },[tasks,assignments,checklist,day])
  const workloadLevel=(score:number)=>score>=90?'Immediate':score>=70?'High':score>=45?'Building':'On track'
  return <aside className="dashboard-focus">
    <div className="focus-panel-heading"><div><span className="focus-kicker">YOUR ACADEMIC DAY</span><h2>In focus</h2></div><button className="focus-icon-button" onClick={()=>void load()} aria-label="Refresh schedule"><RefreshCw size={15}/></button></div>
    {error&&<p className="focus-error">{error}</p>}
    <section className="focus-section"><div className="focus-section-title"><span><Gauge size={15}/> Workload signal</span><button onClick={onOpenTasks}>Manage work</button></div>
      {loading?<p className="focus-empty">Assessing your workload…</p>:workload.length===0?<p className="focus-empty">No active work to assess.</p>:<div className="focus-workload-list">{workload.slice(0,3).map(item=><article className="focus-workload-item" key={item.kind+item.id}><div className="focus-workload-top"><strong>{item.title}</strong><span className={'focus-workload-level '+(item.score>=70?'high':'')}>{workloadLevel(item.score)}</span></div><div className="focus-workload-meta"><span>{item.kind} · {courseName(item.course_id)}</span><span>{item.reason}</span></div><div className="focus-workload-track"><span style={{width:item.score+'%'}}/></div></article>)}</div>}
      <p className="focus-workload-note">Priority is calculated from deadline proximity, task priority and remaining checklist work.</p>
    </section>
    <section className="focus-section"><div className="focus-section-title"><span><ListTodo size={15}/> My tasks</span><button onClick={onOpenTasks}>View all</button></div>
      {loading?<p className="focus-empty">Loading your tasks…</p>:tasks.length===0?<p className="focus-empty">You're all caught up. No open tasks.</p>:<div className="focus-task-list">{tasks.slice(0,2).map(task=><article className="focus-task" key={task.id}><button onClick={()=>void complete(task.id)} aria-label={'Complete '+task.title}><Check size={13}/></button><div><strong>{task.title}</strong><small>{courseName(task.course_id)} · {dateLabel(task.due_on)}</small></div><span className={'focus-priority '+task.priority}>{task.priority}</span></article>)}</div>}
      <button className="focus-add-button" onClick={onOpenTasks}><Plus size={14}/> Manage tasks</button>
    </section>
    <section className="focus-section"><div className="focus-section-title"><span><CalendarDays size={15}/> Upcoming</span><button onClick={onOpenCalendar}>Calendar</button></div>
      {loading?<p className="focus-empty">Loading your schedule…</p>:upcoming.length===0?<p className="focus-empty">Nothing scheduled yet.</p>:<div className="focus-event-list">{upcoming.slice(0,2).map(event=><article className="focus-event" key={event.id}><span className="focus-event-date">{dateLabel(event.start_date??event.starts_at?.slice(0,10)??null)}</span><div><strong>{event.title}</strong><small><Clock3 size={11}/>{event.starts_at?new Date(event.starts_at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'All day'}</small></div></article>)}</div>}
    </section>
    <p className="focus-privacy">Your schedule and tasks are private to your account.</p>
  </aside>
}
