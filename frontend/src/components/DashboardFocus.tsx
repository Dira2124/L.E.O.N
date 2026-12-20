import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarDays, Check, Clock3, ListTodo, Plus, RefreshCw, Gauge } from 'lucide-react'
import { getSupabaseClient } from '../lib/supabase'

type Task = { id:string; title:string; status:string; priority:string; due_on:string|null; course_id:string|null }
type Assignment = { id:string; title:string; status:string; due_at:string|null; due_on:string|null; course_id:string|null }
type ChecklistItem = { assignment_id:string; is_completed:boolean }
type Event = { id:string; title:string; event_type:string; starts_at:string|null; start_date:string|null; ends_at:string|null; end_date_exclusive:string|null; source_identifier:string|null }
type Course = { id:string; course_code:string|null; title:string }

type FreeWindow = { start:Date; end:Date }
export type AcademicBriefingData = { loading:boolean; availableHours:string; nextOpening:string; priorities:string[]; recommendations:{id:string;title:string;when:string}[] }
export function calculateAvailableTime(events:Event[], now:Date, days=7, bufferMinutes=15):FreeWindow[] {
  const windows:FreeWindow[]=[]
  const dateKey=(d:Date)=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')
  for(let offset=0;offset<days;offset++){
    const date=new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset)
    const dayStart=new Date(date.getFullYear(),date.getMonth(),date.getDate(),8,0)
    const dayEnd=new Date(date.getFullYear(),date.getMonth(),date.getDate(),22,0)
    let cursor=offset===0&&now>dayStart?new Date(now):new Date(dayStart)
    const blocks:FreeWindow[]=[]
    for(const event of events){
      if(event.event_type==='optional_commitment')continue
      if(event.start_date){
        if(dateKey(date)>=event.start_date&&dateKey(date)<(event.end_date_exclusive||event.start_date))blocks.push({start:dayStart,end:dayEnd})
      }else if(event.starts_at&&event.ends_at){
        const start=new Date(new Date(event.starts_at).getTime()-bufferMinutes*60000)
        const end=new Date(new Date(event.ends_at).getTime()+bufferMinutes*60000)
        if(start<dayEnd&&end>dayStart)blocks.push({start:start<dayStart?dayStart:start,end:end>dayEnd?dayEnd:end})
      }
    }
    blocks.sort((a,b)=>a.start.getTime()-b.start.getTime())
    for(const block of blocks){if(block.start>cursor)windows.push({start:new Date(cursor),end:new Date(block.start)});if(block.end>cursor)cursor=new Date(block.end)}
    if(cursor<dayEnd)windows.push({start:new Date(cursor),end:dayEnd})
  }
  return windows.filter(w=>w.end.getTime()-w.start.getTime()>=30*60000)
}
type WorkItem = { id:string; title:string; kind:'Task'|'Assignment'; priority:string; due:string|null; course_id:string|null; remaining:number; score:number; reason:string }

type StudyRecommendation = { id:string; title:string; kind:'Task'|'Assignment'; start:Date; end:Date; reason:string }
export function generateStudyRecommendations(workload:WorkItem[], windows:FreeWindow[], sessionMinutes=60, limit=3):StudyRecommendation[] {
  const recommendations:StudyRecommendation[]=[]
  const slots=windows.map(window=>({start:new Date(window.start),end:new Date(window.end)}))
  for(const item of workload){
    if(recommendations.length>=limit)break
    const slot=slots.find(candidate=>candidate.end.getTime()-candidate.start.getTime()>=30*60000)
    if(!slot)break
    const duration=Math.min(sessionMinutes,Math.floor((slot.end.getTime()-slot.start.getTime())/60000))
    if(duration<30)continue
    const start=new Date(slot.start)
    const end=new Date(start.getTime()+duration*60000)
    const reason=item.reason==='No due date'?'Build steady progress on this '+item.kind.toLowerCase()+'.':item.reason+'; start with focused progress while time is available.'
    recommendations.push({id:item.id,title:item.title,kind:item.kind,start,end,reason})
    slot.start=new Date(end.getTime()+15*60000)
  }
  return recommendations
}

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

export function DashboardFocus({ onOpenTasks, onOpenCalendar, onBriefingChange }: { onOpenTasks:()=>void; onOpenCalendar:()=>void; onBriefingChange:(briefing:AcademicBriefingData)=>void }) {
  const [tasks,setTasks]=useState<Task[]>([])
  const [assignments,setAssignments]=useState<Assignment[]>([])
  const [checklist,setChecklist]=useState<ChecklistItem[]>([])
  const [events,setEvents]=useState<Event[]>([])
  const [courses,setCourses]=useState<Course[]>([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [clockNow,setClockNow]=useState(()=>new Date())
  const load=useCallback(async()=>{
    setLoading(true);setError('')
    try{
      const db=getSupabaseClient()
      const [t,a,p,e,c]=await Promise.all([
        db.from('tasks').select('id,title,status,priority,due_on,course_id').neq('status','completed').neq('status','cancelled'),
        db.from('assignments').select('id,title,status,due_at,due_on,course_id').not('status','in','(submitted,graded,cancelled)'),
        db.from('assignment_checklist_items').select('assignment_id,is_completed'),
        db.from('calendar_events').select('id,title,event_type,starts_at,start_date,ends_at,end_date_exclusive,source_identifier').order('starts_at',{ascending:true,nullsFirst:false}),
        db.from('courses').select('id,course_code,title')
      ])
      for(const result of [t,a,p,e,c]) if(result.error) throw result.error
      setTasks(t.data??[]);setAssignments(a.data??[]);setChecklist(p.data??[]);setEvents(e.data??[]);setCourses(c.data??[])
    }catch(err){setError(err instanceof Error?err.message:'Could not load your schedule.')}
    finally{setLoading(false)}
  },[])
  useEffect(()=>{void load()},[load])
  useEffect(()=>{
    const db=getSupabaseClient()
    const channel=db.channel('academic-day-plan-refresh')
      .on('postgres_changes',{event:'*',schema:'public',table:'tasks'},()=>{void load()})
      .on('postgres_changes',{event:'*',schema:'public',table:'assignments'},()=>{void load()})
      .on('postgres_changes',{event:'*',schema:'public',table:'assignment_checklist_items'},()=>{void load()})
      .on('postgres_changes',{event:'*',schema:'public',table:'calendar_events'},()=>{void load()})
      .subscribe()
    const refreshWhenVisible=()=>{if(document.visibilityState==='visible')void load()}
    window.addEventListener('focus',refreshWhenVisible)
    document.addEventListener('visibilitychange',refreshWhenVisible)
    return()=>{
      window.removeEventListener('focus',refreshWhenVisible)
      document.removeEventListener('visibilitychange',refreshWhenVisible)
      void db.removeChannel(channel)
    }
  },[load])
  useEffect(()=>{const timer=window.setInterval(()=>setClockNow(new Date()),30000);return()=>window.clearInterval(timer)},[])
  async function approveStudySession(item:StudyRecommendation){
    const start=item.start.toISOString()
    const end=item.end.toISOString()
    const approved=window.confirm('Add this study session to your LEON calendar?\n\n'+item.title+'\n'+item.start.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})+' · '+item.start.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'–'+item.end.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'\n\nWhy: '+item.reason+'\n\nLEON will check for conflicts before saving. This action only happens if you approve.')
    if(!approved)return
    try{
      const db=getSupabaseClient()
      const {data:{user},error:userError}=await db.auth.getUser()
      if(userError||!user)throw userError??new Error('Please sign in again before adding a study session.')
      const startDate=item.start.toLocaleDateString('en-CA')
      const endDate=new Date(item.end.getTime()+24*60*60*1000).toLocaleDateString('en-CA')
      const [timedResult,allDayResult]=await Promise.all([
        db.from('calendar_events').select('id,title').neq('event_type','optional_commitment').lt('starts_at',end).gt('ends_at',start).limit(1),
        db.from('calendar_events').select('id,title').neq('event_type','optional_commitment').lt('start_date',endDate).gt('end_date_exclusive',startDate).limit(1)
      ])
      if(timedResult.error)throw timedResult.error
      if(allDayResult.error)throw allDayResult.error
      const conflicts=[...(timedResult.data??[]),...(allDayResult.data??[])]
      if(conflicts.length){
        window.alert('This time now conflicts with “'+conflicts[0].title+'”. LEON has not added the study session. Refresh your Academic Day panel to see updated availability.')
        await load()
        return
      }
      const {error:insertError}=await db.from('calendar_events').insert({
        user_id:user.id,title:item.title,description:'LEON study plan. '+item.reason,
        event_type:'flexible_session',starts_at:start,ends_at:end,
        start_date:null,end_date_exclusive:null,
        timezone_id:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',
        source_kind:'leon_ai',source_system:'leon_plan',
        source_identifier:item.kind.toLowerCase()+':'+item.id+':'+start,
        created_by_kind:'leon_ai',last_modified_by_kind:'leon_ai'
      })
      if(insertError)throw insertError
      window.alert('Approved. “'+item.title+'” has been added to your LEON calendar.')
      await load()
    }catch(err){
      setError(err instanceof Error?'Could not add the approved study session: '+err.message:'Could not add the approved study session.')
    }
  }
  async function complete(id:string){
    const {error}=await getSupabaseClient().from('tasks').update({status:'completed'}).eq('id',id)
    if(error){setError(error.message);return}
    await load()
  }
  const now=clockNow
  const day=now.toLocaleDateString('en-CA')
  const upcoming=events.filter(e=>(e.start_date??e.starts_at?.slice(0,10)??'')>=day).slice(0,4)
  const freeWindows=useMemo(()=>calculateAvailableTime(events,now),[events,day])
  const availableMinutes=freeWindows.reduce((total,w)=>total+(w.end.getTime()-w.start.getTime())/60000,0)
  const nextWindow=freeWindows[0]
  const availabilityLabel=(d:Date)=>d.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})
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
  const recommendations=useMemo(()=>{
    const activePlanned=events.filter(event=>event.event_type==='flexible_session'&&event.source_identifier&&event.starts_at&&event.ends_at&&new Date(event.ends_at)>now)
      .map(event=>{
        const parts=(event.source_identifier??'').split(':')
        const kind=parts[0]==='task'?'Task':parts[0]==='assignment'?'Assignment':null
        const work=kind?workload.find(item=>item.kind===kind&&item.id===parts[1]):undefined
        if(!work)return null
        return {id:work.id,title:event.title,kind:work.kind,start:new Date(event.starts_at!),end:new Date(event.ends_at!),reason:work.reason}
      }).filter((item):item is StudyRecommendation=>item!==null)
    const plannedKeys=new Set(activePlanned.map(item=>item.kind.toLowerCase()+':'+item.id))
    const newSuggestions=generateStudyRecommendations(workload.filter(item=>!plannedKeys.has(item.kind.toLowerCase()+':'+item.id)),freeWindows,60,Math.max(0,3-activePlanned.length))
    return [...activePlanned,...newSuggestions].sort((a,b)=>a.start.getTime()-b.start.getTime()).slice(0,3)
  },[workload,freeWindows,events,now.getTime()])
  useEffect(()=>{
    if(loading){onBriefingChange({loading:true,availableHours:'',nextOpening:'',priorities:[],recommendations:[]});return}
    onBriefingChange({
      loading:false,
      availableHours:(availableMinutes/60).toFixed(1),
      nextOpening:nextWindow?availabilityLabel(nextWindow.start)+' · '+nextWindow.start.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'–'+nextWindow.end.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'No free study window found in the next seven days',
      priorities:workload.slice(0,2).map(item=>item.title+' · '+item.reason),
      recommendations:recommendations.map(item=>({id:item.id,title:item.title,when:availabilityLabel(item.start)+' · '+item.start.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'–'+item.end.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}))
    })
  },[loading,availableMinutes,nextWindow?.start.getTime(),nextWindow?.end.getTime(),workload.map(item=>item.id+item.reason).join('|'),recommendations.map(item=>item.id+item.start.getTime()).join('|'),onBriefingChange])
  return <aside className="dashboard-focus">
    <div className="focus-panel-heading"><div><span className="focus-kicker">YOUR ACADEMIC DAY</span><h2>In focus</h2></div><button className="focus-icon-button" onClick={()=>void load()} aria-label="Refresh schedule"><RefreshCw size={15}/></button></div>
    {error&&<p className="focus-error">{error}</p>}
    <section className="focus-availability"><div className="focus-availability-heading"><span className="focus-availability-kicker">YOUR AVAILABLE STUDY TIME · NEXT 7 DAYS</span><CalendarDays size={17}/></div><strong className="focus-availability-total">{loading?'Calculating…':(availableMinutes/60).toFixed(1)+' hours'}</strong><p className="focus-availability-next">{loading?'Checking your calendar commitments.':nextWindow?'Next opening · '+availabilityLabel(nextWindow.start)+' · '+nextWindow.start.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'–'+nextWindow.end.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'No free study windows found in the next 7 days.'}</p><small>Estimated from your calendar and a 15-minute buffer around commitments.</small></section>
    <section className="focus-section"><div className="focus-section-title"><span><Gauge size={15}/> Workload signal</span><button onClick={onOpenTasks}>Manage work</button></div>
      {loading?<p className="focus-empty">Assessing your workload…</p>:workload.length===0?<p className="focus-empty">No active work to assess.</p>:<div className="focus-workload-list">{workload.slice(0,2).map(item=><article className="focus-workload-item" key={item.kind+item.id}><div className="focus-workload-top"><strong>{item.title}</strong><span className={'focus-workload-level '+(item.score>=70?'high':'')}>{workloadLevel(item.score)}</span></div><div className="focus-workload-meta"><span>{item.kind} · {courseName(item.course_id)}</span><span>{item.reason}</span></div><div className="focus-workload-track"><span style={{width:item.score+'%'}}/></div></article>)}</div>}
      <p className="focus-workload-note">Priority is calculated from deadline proximity, task priority and remaining checklist work.</p>
    </section>
    <section className="focus-section"><div className="focus-section-title"><span><Clock3 size={15}/> Suggested study sessions</span><span className="focus-suggestion-tag">PROPOSED</span></div>
      {loading?<p className="focus-empty">Finding a clear study window…</p>:recommendations.length===0?<p className="focus-empty">No suitable study sessions found in your current availability.</p>:<div className="focus-recommendations">{recommendations.map(item=><article className="focus-recommendation" key={item.id}><div className="focus-recommendation-time"><strong>{item.start.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})}</strong><span>{item.start.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}–{item.end.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})}</span></div><div className="focus-recommendation-detail"><strong>{item.title}</strong><small>{item.kind} · {item.reason}</small>{events.some(event=>event.source_identifier===item.kind.toLowerCase()+':'+item.id+':'+item.start.toISOString())?<span className="focus-session-added"><Check size={13}/> Added to LEON calendar</span>:<button type="button" className="focus-approve-session" onClick={()=>void approveStudySession(item)}>Approve &amp; add to calendar</button>}</div></article>)}</div>}
      <p className="focus-recommendation-note">Suggestions stay visible after being added to your LEON calendar until the session ends. Past sessions are then cleared and replaced as availability allows.</p>
    </section>
    <section className="focus-section"><div className="focus-section-title"><span><ListTodo size={15}/> My tasks</span><button onClick={onOpenTasks}>View all</button></div>
      {loading?<p className="focus-empty">Loading your tasks…</p>:tasks.length===0?<p className="focus-empty">You're all caught up. No open tasks.</p>:<div className="focus-task-list">{tasks.slice(0,1).map(task=><article className="focus-task" key={task.id}><button onClick={()=>void complete(task.id)} aria-label={'Complete '+task.title}><Check size={13}/></button><div><strong>{task.title}</strong><small>{courseName(task.course_id)} · {dateLabel(task.due_on)}</small></div><span className={'focus-priority '+task.priority}>{task.priority}</span></article>)}</div>}
      <button className="focus-add-button" onClick={onOpenTasks}><Plus size={14}/> Manage tasks</button>
    </section>
    <section className="focus-section"><div className="focus-section-title"><span><CalendarDays size={15}/> Upcoming</span><button onClick={onOpenCalendar}>Calendar</button></div>
      {loading?<p className="focus-empty">Loading your schedule…</p>:upcoming.length===0?<p className="focus-empty">Nothing scheduled yet.</p>:<div className="focus-event-list">{upcoming.slice(0,1).map(event=><article className="focus-event" key={event.id}><span className="focus-event-date">{dateLabel(event.start_date??event.starts_at?.slice(0,10)??null)}</span><div><strong>{event.title}</strong><small><Clock3 size={11}/>{event.starts_at?new Date(event.starts_at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'All day'}</small></div></article>)}</div>}
    </section>
    <p className="focus-privacy">Your schedule and tasks are private to your account.</p>
  </aside>
}
