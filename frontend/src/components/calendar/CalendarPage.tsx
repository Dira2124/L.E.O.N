import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { ChevronLeft, ChevronRight, Plus, Trash2, X, Upload, CalendarDays } from 'lucide-react'
import { getSupabaseClient } from '../../lib/supabase'

type Mode = 'month' | 'week' | 'day'
type EventRow = {
  id:string; user_id:string; title:string; description:string|null
  event_type:'fixed_commitment'|'flexible_session'|'optional_commitment'
  starts_at:string|null; ends_at:string|null; start_date:string|null
  end_date_exclusive:string|null; category_id:string|null
  source_kind?:string; source_system?:string|null
}
type Category = {id:string;name:string;color:string}
type ImportEvent = {uid:string;title:string;description:string|null;start:string;end:string;allDay:boolean}
const db=getSupabaseClient()
const key=(d:Date)=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')
const day=(d:Date,n=0)=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+n)
const localInput=(d:Date)=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)
const formatTime=(e:EventRow)=>e.starts_at?new Date(e.starts_at).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'}):'All day'
const eventDay=(e:EventRow)=>e.starts_at?key(new Date(e.starts_at)):(e.start_date||'')
const blank=(d:Date)=>({title:'',description:'',event_type:'fixed_commitment' as EventRow['event_type'],allDay:false,start:localInput(new Date(d.getFullYear(),d.getMonth(),d.getDate(),9)),end:localInput(new Date(d.getFullYear(),d.getMonth(),d.getDate(),10)),startDate:key(d),endDate:key(day(d,1)),category:''})
const unescapeText=(s:string)=>s.replace(/\\n/gi,'\n').replace(/\\,/g,',').replace(/\\;/g,';').replace(/\\\\/g,'\\')
function parseCalendarFile(text:string):ImportEvent[]{
  const lines=text.replace(/\r?\n[ \t]/g,'').split(/\r?\n/)
  const events:ImportEvent[]=[]
  let item:Record<string,{value:string;params:string}>|null=null
  for(const line of lines){
    if(line==='BEGIN:VEVENT'){item={};continue}
    if(line==='END:VEVENT'){if(item?.DTSTART){const start=item.DTSTART.value,allDay=!start.includes('T');const parse=(v:string)=>{if(allDay)return v.slice(0,8).replace(/(\d{4})(\d{2})(\d{2})/,'$1-$2-$3');const z=v.endsWith('Z');const raw=v.replace(/Z$/,'').replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/,'$1-$2-$3T$4:$5:$6');return new Date(z?raw+'Z':raw).toISOString()};const s=parse(start);const e=item.DTEND?parse(item.DTEND.value):(allDay?key(day(new Date(s+'T12:00:00'),1)):new Date(new Date(s).getTime()+3600000).toISOString());events.push({uid:item.UID?.value||String(events.length),title:unescapeText(item.SUMMARY?.value||'Imported calendar event').slice(0,500),description:item.DESCRIPTION?unescapeText(item.DESCRIPTION.value).slice(0,5000):null,start:s,end:e,allDay})}item=null;continue}
    if(!item)continue
    const colon=line.indexOf(':');if(colon<0)continue
    const head=line.slice(0,colon),field=head.split(';')[0].toUpperCase()
    if(['UID','SUMMARY','DESCRIPTION','DTSTART','DTEND'].includes(field))item[field]={value:line.slice(colon+1),params:head}
  }
  return events
}

export function CalendarPage({userId,accessToken}:{userId:string;accessToken:string}){
  const [items,setItems]=useState<EventRow[]>([])
  const [categories,setCategories]=useState<Category[]>([])
  const [mode,setMode]=useState<Mode>('month')
  const [focus,setFocus]=useState(day(new Date()))
  const [busy,setBusy]=useState(true)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState('')
  const [editing,setEditing]=useState<string|null>(null)
  const [open,setOpen]=useState(false)
  const [form,setForm]=useState(()=>blank(new Date()))
  const [preview,setPreview]=useState<ImportEvent[]|null>(null)
  const [fileName,setFileName]=useState('')
  const [importing,setImporting]=useState(false)
  const [notice,setNotice]=useState('')
  const [sourcesOpen,setSourcesOpen]=useState(false)

  const load=useCallback(async()=>{
    setBusy(true);setError('')
    const [a,b]=await Promise.all([
      db.from('calendar_events').select('id,user_id,title,description,event_type,starts_at,ends_at,start_date,end_date_exclusive,category_id,source_kind,source_system').eq('user_id',userId),
      db.from('calendar_categories').select('id,name,color').eq('user_id',userId).order('name')
    ])
    if(a.error)setError('Unable to load events: '+a.error.message);else setItems((a.data||[]) as EventRow[])
    if(b.error)setError('Unable to load categories: '+b.error.message);else setCategories((b.data||[]) as Category[])
    setBusy(false)
  },[userId])
  useEffect(()=>{void load()},[load])

  const dates=useMemo(()=>{
    if(mode==='day')return[focus]
    if(mode==='week'){const first=day(focus,-focus.getDay());return Array.from({length:7},(_,i)=>day(first,i))}
    const first=day(new Date(focus.getFullYear(),focus.getMonth(),1),-new Date(focus.getFullYear(),focus.getMonth(),1).getDay())
    return Array.from({length:42},(_,i)=>day(first,i))
  },[focus,mode])
  const forDate=(d:Date)=>items.filter(e=>{const k=key(d);return e.start_date?k>=e.start_date&&k<(e.end_date_exclusive||e.start_date):eventDay(e)===k}).sort((a,b)=>(a.starts_at||'').localeCompare(b.starts_at||''))
  const startNew=(d:Date)=>{setEditing(null);setForm(blank(d));setError('');setOpen(true)}
  const edit=(e:EventRow)=>{if(e.source_kind==='external_integration')return;setEditing(e.id);setForm({title:e.title,description:e.description||'',event_type:e.event_type,allDay:!!e.start_date,start:e.starts_at?localInput(new Date(e.starts_at)):localInput(new Date()),end:e.ends_at?localInput(new Date(e.ends_at)):localInput(new Date(Date.now()+3600000)),startDate:e.start_date||key(focus),endDate:e.end_date_exclusive||key(day(focus,1)),category:e.category_id||''});setError('');setOpen(true)}
  async function save(ev:FormEvent<HTMLFormElement>){
    ev.preventDefault()
    if(editing && !window.confirm('Save these changes to this LEON calendar event? The existing event details will be replaced.'))return
    setSaving(true);setError('')
    if(form.allDay?form.endDate<=form.startDate:new Date(form.end)<=new Date(form.start)){setError(form.allDay?'End date must be after start date.':'End time must be after start time.');setSaving(false);return}
    const base={title:form.title.trim(),description:form.description.trim()||null,event_type:form.event_type,category_id:form.category||null,timezone_id:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',last_modified_by_kind:'student'}
    const values=form.allDay?{...base,starts_at:null,ends_at:null,start_date:form.startDate,end_date_exclusive:form.endDate}:{...base,starts_at:new Date(form.start).toISOString(),ends_at:new Date(form.end).toISOString(),start_date:null,end_date_exclusive:null}
    const result=editing?await db.from('calendar_events').update(values).eq('id',editing).eq('user_id',userId):await db.from('calendar_events').insert({...values,user_id:userId,source_kind:'student',created_by_kind:'student'})
    if(result.error)setError('Could not save event: '+result.error.message);else{setOpen(false);await load()}
    setSaving(false)
  }
  async function remove(id:string){const event=items.find(x=>x.id===id);if(event?.source_kind==='external_integration'){setError('Imported events are read-only. Remove their source below.');return}if(!window.confirm('Delete this calendar event?'))return;const{error:e}=await db.from('calendar_events').delete().eq('id',id).eq('user_id',userId);if(e)setError('Could not delete event: '+e.message);else await load()}
  async function importFile(file:File){
    setError('');setNotice('')
    if(file.size>5*1024*1024){setError('Please choose an .ics file smaller than 5 MB.');return}
    if(!file.name.toLowerCase().endsWith('.ics')){setError('Please choose an iCalendar (.ics) file.');return}
    try{const parsed=parseCalendarFile(await file.text());if(!parsed.length)throw new Error('No supported VEVENT entries were found in this file.');setFileName(file.name);setPreview(parsed)}catch(e){setError(e instanceof Error?e.message:'Could not read this calendar file.')}
  }
  async function confirmImport(){
    if(!preview)return
    setImporting(true);setError('')
    const source=crypto.randomUUID()
    const rows=preview.map((e,i)=>({user_id:userId,title:e.title,description:e.description,event_type:'fixed_commitment',source_kind:'external_integration',source_system:'ics_upload',source_identifier:source+':'+(e.uid||i),created_by_kind:'external_integration',last_modified_by_kind:'external_integration',timezone_id:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',starts_at:e.allDay?null:e.start,ends_at:e.allDay?null:e.end,start_date:e.allDay?e.start:null,end_date_exclusive:e.allDay?e.end:null}))
    const{error:e}=await db.from('calendar_events').upsert(rows,{onConflict:'user_id,source_system,source_identifier'})
    if(e)setError('Import failed: '+e.message);else{setNotice('Imported '+rows.length+' events from '+fileName+'. These events are read-only in LEON.');setPreview(null);await load()}
    setImporting(false)
  }
  async function removeSource(source:string,label:string){
    if(!window.confirm('Remove all '+label+' events from LEON? This does not change the original calendar.'))return
    const{error:e}=await db.from('calendar_events').delete().eq('user_id',userId).eq('source_system',source)
    if(e)setError('Could not remove imported events: '+e.message);else{setNotice(label+' imports removed from LEON.');await load()}
  }
  const todayKey=key(new Date())
  const upcomingItems=items.filter(e=>(e.start_date??eventDay(e))>=todayKey).sort((a,b)=>(a.starts_at||a.start_date||'').localeCompare(b.starts_at||b.start_date||'')).slice(0,8)
  const priorityLabel=(e:EventRow)=>e.event_type==='fixed_commitment'?'High priority':e.event_type==='optional_commitment'?'Low priority':'Flexible'
  const heading=mode==='month'?focus.toLocaleDateString(undefined,{month:'long',year:'numeric'}):mode==='day'?focus.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'}):dates[0].toLocaleDateString(undefined,{month:'short',day:'numeric'})+' to '+dates[6].toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'})
  const shift=(n:number)=>setFocus(d=>mode==='month'?new Date(d.getFullYear(),d.getMonth()+n,1):day(d,n*(mode==='week'?7:1)))
  const googleCount=items.filter(e=>e.source_system==='google_calendar').length
  const icsCount=items.filter(e=>e.source_system==='ics_upload').length
  const eventActions=(e:EventRow)=><div className="calendar-event-actions">{e.source_kind==='external_integration'?<span className="calendar-readonly-tag">Imported · read only</span>:<><button onClick={()=>edit(e)}>Edit</button><button onClick={()=>void remove(e.id)} aria-label="Delete event"><Trash2 size={14}/></button></>}</div>

  return <section className="page-section calendar-page">
    <div className="calendar-heading"><div><div className="eyebrow">YOUR TIME, IN CONTEXT</div><h1>Calendar</h1><p className="muted">Your commitments, organized around your life.</p></div><div className="calendar-heading-actions"><button className="calendar-secondary" aria-expanded={sourcesOpen} onClick={()=>setSourcesOpen(value=>!value)}><CalendarDays size={16}/>{sourcesOpen?"Close calendar sources":"Add calendar"}</button><button className="calendar-primary" onClick={()=>startNew(focus)}><Plus size={16}/> New event</button></div></div>
    {sourcesOpen&&<section className="calendar-sources"><div className="calendar-sources-heading"><div><div className="eyebrow">CONNECTED SOURCES</div><h2>Bring your calendars together</h2><p className="muted">External calendars are read-only. LEON never changes your original calendar.</p></div><CalendarDays size={20}/></div>
      <div className="calendar-integration-unavailable" role="status"><strong>Google Calendar integration is temporarily unavailable.</strong><p>We’re preparing Google Calendar integration while we finalize LEON’s domain. We look forward to enabling calendar connections and imports once the domain is set up. In the meantime, you can upload a calendar file below.</p></div>
      <div className="calendar-file-import"><div><strong>Import an .ics calendar file</strong><p className="muted">Import a snapshot from Google Calendar, Apple Calendar, or Outlook.</p></div><label className="calendar-primary calendar-file-label"><Upload size={15}/> Choose file<input type="file" accept=".ics,text/calendar" onChange={e=>{const f=e.target.files?.[0];if(f)void importFile(f);e.currentTarget.value=''}}/></label></div>
      {notice&&<p className="academic-notice" role="status">{notice}</p>}
      {preview&&<div className="calendar-import-preview"><div><strong>Review {preview.length} events</strong><span>{fileName} · nothing has been imported yet</span></div><div className="calendar-preview-list">{preview.slice(0,8).map((e,i)=><article key={e.uid+i}><strong>{e.title}</strong><small>{e.allDay?e.start:new Date(e.start).toLocaleString()}</small></article>)}</div>{preview.length>8&&<p className="muted">And {preview.length-8} more events…</p>}<div className="calendar-preview-actions"><button onClick={()=>setPreview(null)}>Cancel</button><button className="calendar-primary" disabled={importing} onClick={()=>void confirmImport()}>{importing?'Importing…':'Confirm import'}</button></div></div>}
      {(googleCount>0||icsCount>0)&&<div className="calendar-source-management"><strong>Imported events in LEON</strong>{googleCount>0&&<div><span>Google Calendar · {googleCount} events</span><button onClick={()=>void removeSource('google_calendar','Google Calendar')}>Remove imports</button></div>}{icsCount>0&&<div><span>ICS files · {icsCount} events</span><button onClick={()=>void removeSource('ics_upload','ICS file')}>Remove imports</button></div>}<small>Removing imports only removes their copies from LEON; original calendars and files are unchanged.</small></div>}
    </section>}
    <div className="calendar-toolbar"><div className="calendar-period"><button onClick={()=>shift(-1)} aria-label="Previous"><ChevronLeft/></button><button onClick={()=>setFocus(day(new Date()))}>Today</button><button onClick={()=>shift(1)} aria-label="Next"><ChevronRight/></button><h2>{heading}</h2></div><div className="calendar-view-switch">{(['month','week','day'] as Mode[]).map(m=><button key={m} className={mode===m?'selected':''} onClick={()=>setMode(m)}>{m[0].toUpperCase()+m.slice(1)}</button>)}</div></div>
    {error&&<p className="calendar-alert" role="alert">{error}</p>}
    {busy?<p className="calendar-empty">Loading your calendar…</p>:<>
      <section className="calendar-upcoming" aria-label="Upcoming events"><div className="calendar-upcoming-heading"><div><div className="eyebrow">WHAT'S AHEAD</div><h2>Upcoming events</h2></div><span>{upcomingItems.length} shown</span></div>{upcomingItems.length===0?<p className="calendar-no-events">No upcoming events yet.</p>:<div className="calendar-upcoming-list">{upcomingItems.map(e=><article className={'calendar-upcoming-item priority-'+(e.event_type==='fixed_commitment'?'high':e.event_type==='optional_commitment'?'low':'flexible')} key={e.id}><div className="calendar-upcoming-date"><strong>{new Date((e.start_date??eventDay(e))+'T12:00:00').toLocaleDateString(undefined,{day:'2-digit'})}</strong><small>{new Date((e.start_date??eventDay(e))+'T12:00:00').toLocaleDateString(undefined,{month:'short'})}</small></div><div className="calendar-upcoming-copy"><strong>{e.title}</strong><small>{new Date((e.start_date??eventDay(e))+'T12:00:00').toLocaleDateString(undefined,{weekday:'short'})} · {formatTime(e)}</small></div><span className="calendar-priority-tag">{priorityLabel(e)}</span>{eventActions(e)}</article>)}</div>}</section>
      {mode==='month'&&<div className="calendar-month">{['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=><div className="calendar-weekday" key={x}>{x}</div>)}{dates.map(d=><button key={key(d)} className={'calendar-day '+(d.getMonth()!==focus.getMonth()?'outside ':'')+(key(d)===key(focus)?'chosen ':'')+(key(d)===key(new Date())?'today':'')} onClick={()=>{setFocus(d);setMode('day')}}><b>{d.getDate()}</b><span>{forDate(d).slice(0,3).map(e=><i key={e.id}>{e.title}</i>)}{forDate(d).length>3&&<small>+{forDate(d).length-3} more</small>}</span></button>)}</div>}
      {mode!=='month'&&<div className="calendar-agenda">{dates.map(d=><div className="calendar-agenda-day" key={key(d)}><button className="calendar-agenda-date" onClick={()=>{setFocus(d);setMode('day')}}><span>{d.toLocaleDateString(undefined,{weekday:'short'})}</span><strong>{d.getDate()}</strong></button><div className="calendar-agenda-events">{forDate(d).length===0?<span className="calendar-no-events">No events scheduled</span>:forDate(d).map(e=><article className="calendar-agenda-event" key={e.id}><div><small>{formatTime(e)}</small><strong>{e.title}</strong>{e.description&&<p>{e.description}</p>}</div>{eventActions(e)}</article>)}<button className="calendar-add-inline" onClick={()=>startNew(d)}><Plus size={13}/> Add event</button></div></div>)}</div>}

    </>}
    <p className="calendar-footnote">LEON-created events can be edited here. Imported calendar events are read-only and do not change their original source.</p>
    {open&&<div className="calendar-modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)setOpen(false)}}><form className="calendar-editor" onSubmit={save}><div className="calendar-editor-heading"><div><div className="eyebrow">{editing?'UPDATE YOUR SCHEDULE':'MAKE SPACE FOR WHAT MATTERS'}</div><h2>{editing?'Edit event':'New event'}</h2></div><button type="button" onClick={()=>setOpen(false)} aria-label="Close"><X/></button></div>
      <label>Event title<input required maxLength={160} value={form.title} onChange={e=>setForm(f=>({...f,title:e.target.value}))} placeholder="e.g. CS 135 lecture"/></label><label>Description<textarea rows={2} value={form.description} onChange={e=>setForm(f=>({...f,description:e.target.value}))}/></label><label>Event type<select value={form.event_type} onChange={e=>setForm(f=>({...f,event_type:e.target.value as EventRow['event_type']}))}><option value="fixed_commitment">Fixed commitment</option><option value="flexible_session">Flexible session</option><option value="optional_commitment">Optional commitment</option></select></label>
      {categories.length>0&&<label>Category<select value={form.category} onChange={e=>setForm(f=>({...f,category:e.target.value}))}><option value="">No category</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}<label className="calendar-checkbox"><input type="checkbox" checked={form.allDay} onChange={e=>setForm(f=>({...f,allDay:e.target.checked}))}/> All-day event</label>
      {form.allDay?<div className="calendar-form-grid"><label>Start date<input type="date" required value={form.startDate} onChange={e=>setForm(f=>({...f,startDate:e.target.value}))}/></label><label>End date<input type="date" required value={form.endDate} onChange={e=>setForm(f=>({...f,endDate:e.target.value}))}/></label></div>:<div className="calendar-form-grid"><label>Starts<input type="datetime-local" required value={form.start} onChange={e=>setForm(f=>({...f,start:e.target.value}))}/></label><label>Ends<input type="datetime-local" required value={form.end} onChange={e=>setForm(f=>({...f,end:e.target.value}))}/></label></div>}
      {error&&<p className="calendar-alert" role="alert">{error}</p>}<div className="calendar-editor-actions"><button type="button" onClick={()=>setOpen(false)}>Cancel</button><button className="calendar-primary" disabled={saving}>{saving?'Saving…':editing?'Save changes':'Create event'}</button></div>
    </form></div>}
  </section>
}
