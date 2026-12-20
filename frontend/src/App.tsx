import { type CSSProperties, type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowRight, CalendarDays, Check, Clock3, Command,
  ListTodo, LoaderCircle, LogOut, Menu, Moon, Plus, RotateCcw, Send,
  Settings, Sparkles, Sun, X, GraduationCap, CircleHelp, Mic, Volume2, Square, Pause, Play, BellRing
} from 'lucide-react'
import { AuthScreen } from './auth/AuthScreen'
import { useAuth } from './auth/AuthContext'
import { LeonApiError, sendLeonMessage, type LeonChatTurn } from './lib/leonApi'
import { LeonIntro } from './components/cinematic/LeonIntro'
import { CalendarPage } from './components/calendar/CalendarPage'
import { AcademicWorkspace } from './components/AcademicWorkspace'
import { DashboardFocus, type AcademicBriefingData } from './components/DashboardFocus'
import { FollowUpsPage } from './components/FollowUpsPage'
import { NotificationsPage } from './components/NotificationsPage'
import { getSupabaseClient } from './lib/supabase'
import './academic.css'

type NavItem = 'Overview' | 'Calendar' | 'My tasks' | 'Courses' | 'Follow-ups' | 'Notifications' | 'Settings'
type Theme = 'system' | 'light' | 'dark'
type SpeechRecognitionAlternativeLike = { transcript: string }
type SpeechRecognitionResultLike = { 0: SpeechRecognitionAlternativeLike; isFinal: boolean }
type SpeechRecognitionEventLike = { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> }
type SpeechRecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type SpeechRecognitionConstructor = new () => SpeechRecognitionLike
declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor
    webkitSpeechRecognition?: SpeechRecognitionConstructor
  }
}
type ChatMessage = LeonChatTurn & {
  id: string
  state: 'sending' | 'sent' | 'failed'
}

type OverviewTask = {
  id: string
  title: string
  course_id: string | null
  due_on: string | null
  priority: string
  status: string
  courseLabel: string
}

const accents = [
  { name: 'Ion', value: '#75d9ce' },
  { name: 'Cobalt', value: '#8faeff' },
  { name: 'Orchid', value: '#c4a0ff' },
  { name: 'Amber', value: '#f2bd78' },
]

function App() {
  const { user, session, loading, signOut } = useAuth()
  const [active, setActive] = useState<NavItem>('Overview')
  const [academicDayCollapsed, setAcademicDayCollapsed] = useState(false)
  const [tasks, setTasks] = useState<OverviewTask[]>([])
  const [tasksLoading, setTasksLoading] = useState(true)
  const [tasksError, setTasksError] = useState('')
  const [message, setMessage] = useState('')
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [academicBriefing, setAcademicBriefing] = useState<AcademicBriefingData>({loading:true,availableHours:'',nextOpening:'',priorities:[],recommendations:[]})
  const updateAcademicBriefing = useCallback((value:AcademicBriefingData) => setAcademicBriefing(value), [])
  const [thinking, setThinking] = useState(false)
  const [responding, setResponding] = useState(false)
  const [listening, setListening] = useState(false)
  const [voiceError, setVoiceError] = useState('')
  const [speechPaused, setSpeechPaused] = useState(false)
  const [voiceName, setVoiceName] = useState(() => localStorage.getItem('leon-reading-voice') ?? 'Google UK English Male')
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([])
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const dictationBaseRef = useRef('')
  const speechQueueRef = useRef<string[]>([])
  const speechVoiceRef = useRef<SpeechSynthesisVoice | undefined>(undefined)
  const [introVisible, setIntroVisible] = useState(() => !sessionStorage.getItem('leon-intro-seen-v3'))
  const finishIntro = useCallback(() => { sessionStorage.setItem('leon-intro-seen-v3', '1'); setIntroVisible(false) }, [])
  const [chatError, setChatError] = useState<LeonApiError | null>(null)
  const [mobileNav, setMobileNav] = useState(false)
  const [clockNow, setClockNow] = useState(() => new Date())
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [deleteError, setDeleteError] = useState('')
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const chatEndRef = useRef<HTMLDivElement>(null)
  const messageInputRef = useRef<HTMLInputElement>(null)
  const [theme, setTheme] = useState<Theme>(() => {
    const savedTheme = localStorage.getItem('leon-theme')
    return savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'system'
  })
  const [accent, setAccent] = useState(() => {
    const savedAccent = localStorage.getItem('leon-accent')
    return savedAccent && /^#[\da-f]{6}$/i.test(savedAccent) ? savedAccent : accents[0].value
  })

  useEffect(() => {
    if (!('speechSynthesis' in window)) return
    const loadVoices = () => setAvailableVoices(window.speechSynthesis.getVoices())
    loadVoices()
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', loadVoices)
  }, [])

  useEffect(() => () => {
    recognitionRef.current?.stop()
    window.speechSynthesis?.cancel()
  }, [])

  useEffect(() => {
    const clock = window.setInterval(() => setClockNow(new Date()), 30_000)
    return () => window.clearInterval(clock)
  }, [])

  useEffect(() => { localStorage.setItem('leon-reading-voice', voiceName) }, [voiceName])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.setProperty('--accent', accent)
    localStorage.setItem('leon-theme', theme)
    localStorage.setItem('leon-accent', accent)
  }, [theme, accent])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [chat, thinking])

  useEffect(() => {
    if (!responding) return
    const timeout = window.setTimeout(() => setResponding(false), 1800)
    return () => window.clearTimeout(timeout)
  }, [responding])

  const loadOverviewTasks = useCallback(async () => {
    setTasksLoading(true)
    setTasksError('')
    try {
      const db = getSupabaseClient()
      const [taskResult, courseResult] = await Promise.all([
        db.from('tasks').select('id,title,course_id,due_on,priority,status').order('due_on', { ascending: true, nullsFirst: false }).limit(12),
        db.from('courses').select('id,course_code,title'),
      ])
      if (taskResult.error) throw taskResult.error
      if (courseResult.error) throw courseResult.error
      const courseLabels = new Map((courseResult.data ?? []).map(course => [
        course.id,
        [course.course_code, course.title].filter(Boolean).join(' · '),
      ]))
      const rows = (taskResult.data ?? []).map(task => ({
        ...task,
        courseLabel: task.course_id ? courseLabels.get(task.course_id) ?? 'Course unavailable' : 'No course linked',
      }))
      rows.sort((a, b) => {
        const aDone = a.status === 'completed'
        const bDone = b.status === 'completed'
        if (aDone !== bDone) return aDone ? 1 : -1
        return (a.due_on ?? '9999-12-31').localeCompare(b.due_on ?? '9999-12-31')
      })
      setTasks(rows)
    } catch (error) {
      setTasksError(error instanceof Error ? error.message : 'Could not load your tasks.')
    } finally {
      setTasksLoading(false)
    }
  }, [])

  useEffect(() => {
    if (user && active === 'Overview') void loadOverviewTasks()
  }, [user, active, loadOverviewTasks])

  async function toggleTask(task: OverviewTask) {
    const nextStatus = task.status === 'completed' ? 'open' : 'completed'
    setTasksError('')
    try {
      const { error } = await getSupabaseClient().from('tasks').update({ status: nextStatus }).eq('id', task.id)
      if (error) throw error
      await loadOverviewTasks()
    } catch (error) {
      setTasksError(error instanceof Error ? error.message : 'Could not update this task.')
    }
  }

  function formatTaskDue(value: string | null) {
    if (!value) return 'No due date'
    const date = new Date(value + 'T12:00:00')
    const today = new Date()
    const tomorrow = new Date()
    tomorrow.setDate(today.getDate() + 1)
    const day = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
    if (day(date) === day(today)) return 'Today'
    if (day(date) === day(tomorrow)) return 'Tomorrow'
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = message.trim()
    if (!trimmed || thinking) return
    const accessToken = session?.access_token
    if (!accessToken) {
      setChatError(new LeonApiError('Your sign-in session has expired. Sign in again to continue.', 401))
      return
    }

    const messageId = crypto.randomUUID()
    const userMessage: ChatMessage = {
      id: messageId,
      role: 'user',
      content: trimmed,
      state: 'sending',
    }
    const previousTurns = chat
      .filter(turn => turn.state === 'sent')
      .slice(-8)
    let historyCharacters = trimmed.length
    const history: LeonChatTurn[] = []
    for (const turn of [...previousTurns].reverse()) {
      if (history.length >= 8 || historyCharacters + turn.content.length > 12_000) break
      history.unshift({ role: turn.role, content: turn.content })
      historyCharacters += turn.content.length
    }

    setChat(current => [...current, userMessage])
    setMessage('')
    setChatError(null)
    setThinking(true)
    try {
      const response = await sendLeonMessage(trimmed, history, accessToken)
      setResponding(true)
      setChat(current => [
        ...current.map(turn => turn.id === messageId ? { ...turn, state: 'sent' as const } : turn),
        {
          id: crypto.randomUUID(),
          role: 'assistant',
          content: response.reply,
          state: 'sent',
        },
      ])
    } catch (error) {
      setChat(current => current.map(turn => turn.id === messageId ? { ...turn, state: 'failed' } : turn))
      setChatError(error instanceof LeonApiError
        ? error
        : new LeonApiError('LEON could not complete that request. Please try again.', 0))
    } finally {
      setThinking(false)
    }
  }

  function toggleDictation() {
    setVoiceError('')
    if (listening) {
      recognitionRef.current?.stop()
      setListening(false)
      return
    }
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition
    if (!Recognition) {
      setVoiceError('Speech recognition is not supported in this browser. Try the latest Chrome or Edge.')
      return
    }
    const recognition = new Recognition()
    recognition.lang = navigator.language || 'en-CA'
    recognition.continuous = true
    recognition.interimResults = true
    dictationBaseRef.current = message.trim()
    recognition.onresult = event => {
      let transcript = ''
      for (let i = 0; i < event.results.length; i += 1) transcript += event.results[i][0].transcript
      const base = dictationBaseRef.current
      setMessage(base ? base + ' ' + transcript.trim() : transcript.trim())
    }
    recognition.onerror = () => {
      setListening(false)
      setVoiceError('Microphone recognition stopped. Check microphone permission and try again.')
    }
    recognition.onend = () => setListening(false)
    recognitionRef.current = recognition
    try {
      recognition.start()
      setListening(true)
      messageInputRef.current?.focus()
    } catch {
      setVoiceError('Could not start the microphone. Please try again.')
    }
  }

  function speakNextChunk() {
    const next = speechQueueRef.current.shift()
    if (!next) {
      setSpeechPaused(false)
      return
    }
    const utterance = new SpeechSynthesisUtterance(next)
    if (speechVoiceRef.current) utterance.voice = speechVoiceRef.current
    utterance.rate = 0.94
    utterance.pitch = 1
    utterance.onend = () => speakNextChunk()
    utterance.onerror = () => {
      speechQueueRef.current = []
      setSpeechPaused(false)
      setVoiceError('The selected voice stopped unexpectedly. Try another installed voice.')
    }
    window.speechSynthesis.speak(utterance)
  }

  function speakReply(text: string) {
    if (!('speechSynthesis' in window)) {
      setVoiceError('Text-to-speech is not supported in this browser.')
      return
    }
    window.speechSynthesis.cancel()
    setVoiceError('')
    const selected = availableVoices.find(voice => voice.name === voiceName)
    speechVoiceRef.current = selected
    const cleanText = text.replace(/\\s+/g, ' ').trim()
    const sentences = cleanText.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [cleanText]
    const chunks: string[] = []
    for (const sentence of sentences) {
      let remaining = sentence.trim()
      while (remaining.length > 220) {
        let splitAt = remaining.lastIndexOf(' ', 220)
        if (splitAt < 100) splitAt = 220
        chunks.push(remaining.slice(0, splitAt).trim())
        remaining = remaining.slice(splitAt).trim()
      }
      if (remaining) chunks.push(remaining)
    }
    speechQueueRef.current = chunks
    setSpeechPaused(false)
    speakNextChunk()
  }

  function toggleSpeechPause() {
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume()
      setSpeechPaused(false)
    } else if (window.speechSynthesis.speaking) {
      window.speechSynthesis.pause()
      setSpeechPaused(true)
    }
  }

  function stopSpeech() {
    speechQueueRef.current = []
    window.speechSynthesis.cancel()
    setSpeechPaused(false)
  }

  function startNewConversation() {
    if (thinking) return
    setChat([])
    setChatError(null)
    setMessage('')
    messageInputRef.current?.focus()
  }

  async function handleDeleteAccount() {
    if (deleteConfirmation !== 'DELETE' || !session?.access_token) return
    setDeletingAccount(true)
    setDeleteError('')
    try {
      const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL?.trim() || 'https://l-e-o-n.onrender.com').replace(/\/+$/, '')
      const response = await fetch(`${apiBaseUrl}/api/account`, { method: 'DELETE', headers: { Authorization: `Bearer ${session.access_token}` } })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(typeof payload.detail === 'string' ? payload.detail : 'Account deletion could not be completed.')
      await signOut()
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Account deletion could not be completed. Please try again.')
    } finally {
      setDeletingAccount(false)
    }
  }

  async function handleSignOut() {
    setLogoutError('')
    try {
      await signOut()
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Could not sign out. Please try again.')
    }
  }

  const nav: { label: NavItem; icon: typeof Sparkles }[] = [
    { label: 'Overview', icon: Sparkles },
    { label: 'Calendar', icon: CalendarDays },
    { label: 'My tasks', icon: ListTodo },
    { label: 'Courses', icon: GraduationCap },
    { label: 'Follow-ups', icon: BellRing },
  ]

  if (loading) {
    return <main className="auth-loading"><div className="brand-mark">L</div><span>Restoring your LEON session…</span></main>
  }

  if (!user) return <AuthScreen />

  return (
    <div className="app-shell">
      {introVisible && <LeonIntro onComplete={finishIntro} />}
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark">L</div>
          <div className="brand-copy"><div className="brand-name">LEON</div><div className="brand-sub">LEARNING ENGINE</div></div>
          <button className="icon-button mobile-close" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={18}/></button>
        </div>
        <div className="workspace-label">YOUR SPACE</div>
        <nav aria-label="Main navigation">
          {nav.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-item ${active === label ? 'active' : ''}`} onClick={() => { setActive(label); setMobileNav(false) }} aria-current={active === label ? 'page' : undefined}>
              <Icon size={19}/><span>{label === 'Overview' ? 'LEON' : label === 'My tasks' ? 'Tasks' : label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note"><Sparkles size={15}/><p>Think clearly.<br/><strong>Move with intention.</strong></p></div>
          <button className="nav-item settings-link" onClick={() => { setActive('Settings'); setMobileNav(false); setDeleteConfirmation(''); setDeleteError('') }} aria-label="Open settings"><Settings size={17}/><span>Settings</span></button>
          <button className="nav-item signout-link" onClick={() => void handleSignOut()}><LogOut size={17}/><span>Sign out</span></button>
          {logoutError && <p className="logout-error" role="alert">{logoutError}</p>}
          <div className="profile"><div className="avatar">{user.email?.slice(0, 1).toUpperCase() ?? 'S'}</div><div><strong>{user.email ?? 'Student account'}</strong><small>Personal workspace</small></div></div>
        </div>
      </aside>

      {mobileNav && <button className="mobile-scrim" onClick={() => setMobileNav(false)} aria-label="Close navigation"/>}

      <main className="main-area">
        <header className="topbar desktop-topbar">
          <div className="topbar-left desktop-menu-wrap">
            <button className="desktop-menu-button" onClick={() => setMobileNav(open => !open)} aria-label="Toggle navigation menu" aria-expanded={mobileNav}><Menu size={19}/></button>
            <div className="desktop-location"><strong>{active === 'Overview' ? 'L.E.O.N' : active.toUpperCase()}</strong></div>

          </div>
          <div className="desktop-topbar-right">
            <button type="button" className={`header-notifications ${active === 'Notifications' ? 'active' : ''}`} onClick={() => setActive('Notifications')} aria-label="Open notifications" aria-current={active === 'Notifications' ? 'page' : undefined} title="Notifications">
              <BellRing size={18}/>
              <span>Notifications</span>
            </button>
            <div className="desktop-clock" aria-label="Current local date and time">
              <span>{new Intl.DateTimeFormat('en-CA', { weekday: 'short', month: 'short', day: 'numeric' }).format(clockNow).toUpperCase()}</span>
              <strong>{new Intl.DateTimeFormat('en-CA', { hour: '2-digit', minute: '2-digit' }).format(clockNow)}</strong>
            </div>
          </div>
        </header>

        <div className={`content ${active === 'Overview' ? 'desktop-home-content' : ''}`}>
          {active === 'Overview' && (
            <>
              <section className={`command-stage leon-stage ${chat.length > 0 ? 'has-conversation' : ''} ${academicDayCollapsed ? 'academic-day-collapsed' : ''}`} aria-labelledby="leon-heading">
                <div className="command-copy">
                  
                  <div className="conversation-toolbar">
                    <span className="conversation-label"><Sparkles size={14}/> YOUR WORKSPACE</span>
                    <div className="conversation-layout-controls">
                      <button type="button" className="layout-toggle" onClick={()=>setAcademicDayCollapsed(value=>!value)} aria-expanded={!academicDayCollapsed}>{academicDayCollapsed?'Show Academic Day':'Hide Academic Day'}</button>
                      <button className="new-conversation" onClick={startNewConversation} disabled={thinking} aria-label="Start a new conversation"><RotateCcw size={14}/><span>New chat</span></button>
                    </div>
                  </div>
                  <div className="leon-transcript" role="log" aria-live="polite" aria-relevant="additions text" aria-label="Conversation with LEON">
                    {chat.length === 0 && <div className="leon-welcome academic-briefing">
                      <div className="briefing-heading"><Sparkles size={17}/><div><span>TODAY AT A GLANCE</span><strong>Here’s what’s ahead.</strong></div></div>
                      {academicBriefing.loading?<p className="briefing-loading">I’m checking your calendar and academic workload…</p>:<>
                        <div className="briefing-availability"><div><span>AVAILABLE STUDY TIME</span><strong>{academicBriefing.availableHours} <small>hours</small></strong></div><p><CalendarDays size={14}/>{academicBriefing.nextOpening}</p></div>
                        <div className="briefing-columns">
                          <section className="briefing-priorities"><span className="briefing-section-label">NEEDS YOUR ATTENTION</span>{academicBriefing.priorities.length?academicBriefing.priorities.map((item,index)=><div className="briefing-priority" key={index}><i>{index+1}</i><strong>{item}</strong></div>):<p>You’re all caught up.</p>}</section>
                          <section className="briefing-suggestions"><span className="briefing-section-label">SUGGESTED STUDY SESSIONS</span>{academicBriefing.recommendations.length?academicBriefing.recommendations.map(item=><div className="briefing-suggestion" key={item.id}><strong>{item.title}</strong><small>{item.when}</small></div>):<p>No study sessions suggested yet.</p>}</section>
                        </div>
                        <p className="briefing-footer">These are planning suggestions only. Nothing has been added to your calendar. Ask me anything or tell me what you’d like to work on.</p>
                      </>}
                    </div>}
                    {chat.map(turn => (
                      <article key={turn.id} className={`chat-turn ${turn.role} ${turn.state}`}>
                        <div className="chat-turn-meta"><span>{turn.role === 'assistant' ? 'LEON' : 'YOU'}</span>{turn.state === 'sending' && <small>Sending…</small>}{turn.state === 'failed' && <small>Not delivered</small>}</div>
                        <p>{turn.content}</p>
                        {turn.role === 'assistant' && <div className="leon-speech-actions">
                          <button type="button" onClick={() => speakReply(turn.content)} aria-label="Read response aloud" title="Read aloud"><Volume2 size={14}/> Read aloud</button>
                        </div>}
                      </article>
                    ))}
                    {thinking && <div className="thinking-state"><span className="thinking-dots"><i/><i/><i/></span><span>LEON is thinking</span></div>}
                    <div ref={chatEndRef}/>
                  </div>
                  {chatError && <div className="leon-error" role="alert">
                    <span>{chatError.message}</span>
                    {chatError.status === 401 && <button onClick={() => void handleSignOut()}>Sign out</button>}
                  </div>}
                  <form className="command-input leon-input" onSubmit={sendMessage}>
                    <Command size={17} aria-hidden="true"/>
                    <input ref={messageInputRef} value={message} onChange={event => setMessage(event.target.value)} placeholder="Ask LEON anything..." aria-label="Message LEON" maxLength={4000} disabled={thinking}/>
                    <button type="button" className={listening ? 'voice-mic-button listening' : 'voice-mic-button'} onClick={toggleDictation} aria-label={listening ? 'Stop dictation' : 'Start voice input'} title={listening ? 'Stop dictation' : 'Voice input'}>{listening ? <Square size={15}/> : <Mic size={17}/>}</button>
                    <button type="submit" aria-label="Send message" disabled={thinking || !message.trim()}>{thinking ? <LoaderCircle className="thinking-spinner" size={17}/> : <Send size={16}/>}</button>
                  </form>
                  {voiceError && <p className="voice-feedback" role="status">{voiceError}</p>}
                  {listening && <p className="voice-feedback voice-live">Listening. Your words will appear in the message field for review.</p>}
                </div>
                <DashboardFocus onOpenTasks={() => setActive('My tasks')} onOpenCalendar={() => setActive('Calendar')} onBriefingChange={updateAcademicBriefing} />
              </section>

              <section className="workload-section">
                <div className="section-heading">
                  <div><div className="eyebrow">ON YOUR PLATE</div><h2>Priority tasks</h2></div>
                  <button className="text-button" onClick={() => setActive('My tasks')}>All tasks <ArrowRight size={14}/></button>
                </div>
                <div className="workload-layout">
                  <div className="task-stream">
                    {tasksLoading && <p className="muted small-note">Loading your tasks…</p>}
                    {!tasksLoading && tasksError && <p className="academic-error" role="alert">{tasksError}</p>}
                    {!tasksLoading && !tasksError && tasks.length === 0 && <p className="muted small-note">No tasks yet. Add your first task to start building your academic plan.</p>}
                    {tasks.map((task, index) => (
                      <div className={`task-row ${task.status === 'completed' ? 'task-done' : ''}`} key={task.id}>
                        <span className="task-index">0{index + 1}</span>
                        <button className={`task-check ${task.status === 'completed' ? 'checked' : ''}`} onClick={() => void toggleTask(task)} aria-label={task.status === 'completed' ? 'Mark incomplete' : 'Mark complete'}>{task.status === 'completed' && <Check size={12}/>}</button>
                        <div className="task-main"><strong>{task.title}</strong><small>{task.courseLabel}</small></div>
                        <span className={`task-due ${formatTaskDue(task.due_on) === 'Today' ? 'due-now' : ''}`}><Clock3 size={12}/>{formatTaskDue(task.due_on)}</span>
                        <span className={`priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
                      </div>
                    ))}
                    <button className="add-task" onClick={() => setActive('My tasks')}><Plus size={15}/> Add a task</button>
                  </div>
                  <aside className="next-step">
                    <div className="next-step-top"><span className="eyebrow">A PLACE TO START</span><span className="nudge-icon"><Sparkles size={15}/></span></div>
                    <p>Choose one priority, give it a focused start, and let the rest of your plan follow.</p>
                    <button onClick={() => setActive('My tasks')}>Find your next step <ArrowRight size={14}/></button>
                  </aside>
                </div>
              </section>
              <div className="bottom-note"><CircleHelp size={14}/><span>LEON can read your courses, assignments, tasks, and calendar to help you plan. Changes to your records are not enabled through chat yet.</span></div>
            </>
          )}

          {active === 'My tasks' && <AcademicWorkspace key={active} initialTab={active} />}

          {active === 'Calendar' && user && <CalendarPage userId={user.id} accessToken={session?.access_token ?? ''} />}
          {active === 'Courses' && <AcademicWorkspace key={active} initialTab={active} />}
          {active === 'Follow-ups' && <FollowUpsPage />}
          {active === 'Notifications' && <NotificationsPage />}
          {active === 'Settings' && (
            <section className="settings-page" aria-labelledby="settings-title">
              <div className="settings-page-inner">
                <div className="settings-heading"><div><div className="eyebrow">PERSONALIZE YOUR SPACE</div><h1 id="settings-title">Settings</h1><p className="settings-page-intro">Manage how LEON looks, sounds, and works for you.</p></div></div>
                <div className="settings-group"><span className="settings-label">COLOR MODE</span><div className="theme-options">
                  {([{ value: 'system', label: 'System', icon: Command }, { value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }] as const).map(({ value, label, icon: Icon }) => <button key={value} className={`theme-option ${theme === value ? 'selected' : ''}`} onClick={() => setTheme(value)} aria-pressed={theme === value}><Icon size={16}/>{label}</button>)}
                </div></div>
                <div className="settings-group"><span className="settings-label">ACCENT COLOR</span><div className="accent-options">
                  {accents.map(color => <button key={color.value} className={`accent-swatch ${accent.toLowerCase() === color.value ? 'selected' : ''}`} style={{ '--swatch': color.value } as CSSProperties} onClick={() => setAccent(color.value)} aria-label={`${color.name} accent`} aria-pressed={accent.toLowerCase() === color.value}/>)}
                  <label className="custom-accent" title="Choose a custom accent color"><input type="color" value={accent} onChange={event => setAccent(event.target.value)} aria-label="Choose custom accent color"/><span>Custom</span></label>
                </div></div>
                <div className="settings-group"><span className="settings-label">READING VOICE</span><label className="settings-select-label" htmlFor="settings-reading-voice">Choose LEON’s voice</label><div className="settings-voice-controls"><select id="settings-reading-voice" className="settings-select" value={voiceName} onChange={event => setVoiceName(event.target.value)}><option value="">Browser default voice</option>{availableVoices.map(voice => <option key={voice.voiceURI} value={voice.name}>{voice.name} ({voice.lang})</option>)}</select><button type="button" className="icon-button" onClick={toggleSpeechPause} disabled={!window.speechSynthesis?.speaking} aria-label={speechPaused ? 'Resume speech' : 'Pause speech'}>{speechPaused ? <Play size={15}/> : <Pause size={15}/>}</button><button type="button" className="icon-button" onClick={stopSpeech} disabled={!window.speechSynthesis?.speaking} aria-label="Stop reading"><Square size={14}/></button></div><p className="settings-footnote">Google UK English Male is the default when that voice is installed in your browser. Available voices depend on your device.</p></div>
                <div className="settings-group"><span className="settings-label">LEON INTRODUCTION</span><button className="theme-option" onClick={() => { sessionStorage.removeItem('leon-intro-seen'); setIntroVisible(true) }}><Sparkles size={16}/> Replay cinematic introduction</button><p className="settings-footnote">Learning Engine for Organization and Navigation.</p></div>
                <section className="settings-group settings-data-transparency" aria-labelledby="settings-data-title">
                  <span className="settings-label">YOUR PRIVACY</span>
                  <h2 id="settings-data-title">Your data, explained</h2>
                  <p>LEON uses information you choose to provide to run your academic workspace. We do not sell your personal information, and we do not use it to serve you targeted ads.</p>
                  <div className="settings-data-block">
                    <h3>What LEON handles</h3>
                    <ul>
                      <li><strong>Account details:</strong> your email address and authentication information, managed through Supabase.</li>
                      <li><strong>Academic workspace:</strong> courses, assignments, tasks, calendar events, reminders, follow-ups, and preferences you add.</li>
                      <li><strong>Files you choose to upload:</strong> course outlines are read by LEON to extract course and schedule details. The extraction endpoint processes the file for that request and does not save the uploaded file as a stored LEON record.</li>
                      <li><strong>AI conversations:</strong> the messages you send and a limited snapshot of relevant academic records may be sent to Google Gemini to produce a response.</li>
                      <li><strong>Imported calendar details:</strong> events from calendar files you choose to import are stored in your LEON calendar. Google Calendar connection is currently unavailable in the app.</li>
                    </ul>
                  </div>
                  <div className="settings-data-block">
                    <h3>What we do not ask you for</h3>
                    <p>LEON is not designed to request government identification numbers, financial account details, precise location history, biometric identifiers, medical records, or other sensitive personal details. We do not need those details to provide academic planning.</p>
                    <p>Some fields, such as task descriptions, calendar notes, and AI messages, accept free text. If you choose to type sensitive information into them, it may be processed as described here. Please don't enter information you don't want LEON or its service providers to process.</p>
                  </div>
                  <div className="settings-data-block">
                    <h3>Where information goes</h3>
                    <p>Supabase provides account authentication and database storage. Render hosts LEON's backend, and Vercel hosts the web app. When you use AI chat, your message and relevant academic context are sent to Google's Gemini API. These providers process information to deliver their services under their own applicable terms and policies.</p>
                  </div>
                  <div className="settings-data-block">
                    <h3>What we use it for</h3>
                    <p>Only to sign you in, save and display your workspace, organize your academic schedule, provide the features you request, and maintain and secure LEON. LEON does not sell your personal information.</p>
                  </div>
                  <div className="settings-data-block">
                    <h3>Your choices and deletion</h3>
                    <p>You choose what academic information to add and whether to use AI chat or import a calendar. You can delete individual records in the app where those controls are available. You can permanently delete your account in this Settings page. Account deletion removes your Supabase Auth account and associated user-linked database records through cascading deletion. Limited copies may remain temporarily in provider backups or logs under their retention practices, or where required by law.</p>
                  </div>
                  <a className="settings-data-policy-link" href="/privacy-policy.html" target="_blank" rel="noreferrer">Read the full Privacy Policy</a>
                </section>
                <div className="settings-group settings-legal"><span className="settings-label">LEGAL & PRIVACY</span><div><a href="/privacy-policy.html" target="_blank" rel="noreferrer">Privacy policy</a><a href="/terms-of-service.html" target="_blank" rel="noreferrer">Terms of service</a><a href="/about.html" target="_blank" rel="noreferrer">About LEON</a></div></div>
                <div className="settings-group settings-danger-zone">
                  <span className="settings-label">ACCOUNT</span><h2>Delete account</h2>
                  <p>This permanently deletes your LEON sign-in account. This action cannot be undone. Type <strong>DELETE</strong> to confirm.</p>
                  <input className="settings-delete-input" value={deleteConfirmation} onChange={event => setDeleteConfirmation(event.target.value)} placeholder="Type DELETE to confirm" aria-label="Type DELETE to confirm account deletion" autoComplete="off"/>
                  {deleteError && <p className="settings-delete-error" role="alert">{deleteError}</p>}
                  <button className="settings-delete-button" type="button" disabled={deleteConfirmation !== 'DELETE' || deletingAccount} onClick={() => void handleDeleteAccount()}>{deletingAccount ? 'Deleting account…' : 'Permanently delete account'}</button>
                </div>
                <p className="settings-footnote">Your appearance and voice preferences are saved on this device.</p>
              </div>
            </section>
          )}
        </div>
      </main>



    </div>
  )
}

export default App
