import { type CSSProperties, type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity, ArrowRight, Bell, CalendarDays, Check, ChevronRight,
  CircleHelp, Clock3, Command, GraduationCap, LayoutDashboard,
  ListTodo, LoaderCircle, LogOut, Menu, Moon, Plus, RotateCcw, Send,
  Settings, Sparkles, Sun, X, StickyNote, Folder, Globe2
} from 'lucide-react'
import { AuthScreen } from './auth/AuthScreen'
import { useAuth } from './auth/AuthContext'
import { LeonApiError, sendLeonMessage, type LeonChatTurn } from './lib/leonApi'
import { LeonIntro } from './components/cinematic/LeonIntro'
import { CalendarPage } from './components/calendar/CalendarPage'

type NavItem = 'Overview' | 'Calendar' | 'My tasks' | 'Notes' | 'Files' | 'Browser' | 'Courses'
type Theme = 'system' | 'light' | 'dark'
type ChatMessage = LeonChatTurn & {
  id: string
  state: 'sending' | 'sent' | 'failed'
}

const initialTasks = [
  { id: 1, title: 'Review lecture notes', course: 'ENVS 178', due: 'Today', priority: 'High', done: false },
  { id: 2, title: 'Work on programming assignment', course: 'CS 135', due: 'Tomorrow', priority: 'High', done: false },
  { id: 3, title: 'Read assigned chapter', course: 'ENVS 195', due: 'Friday', priority: 'Normal', done: false },
]

const accents = [
  { name: 'Ion', value: '#75d9ce' },
  { name: 'Cobalt', value: '#8faeff' },
  { name: 'Orchid', value: '#c4a0ff' },
  { name: 'Amber', value: '#f2bd78' },
]

function App() {
  const { user, session, loading, signOut } = useAuth()
  const [active, setActive] = useState<NavItem>('Overview')
  const [tasks, setTasks] = useState(initialTasks)
  const [message, setMessage] = useState('')
  const [chat, setChat] = useState<ChatMessage[]>([])
  const [thinking, setThinking] = useState(false)
  const [responding, setResponding] = useState(false)
  const [introVisible, setIntroVisible] = useState(() => !sessionStorage.getItem('leon-intro-seen'))
  const finishIntro = useCallback(() => { sessionStorage.setItem('leon-intro-seen', '1'); setIntroVisible(false) }, [])
  const [chatError, setChatError] = useState<LeonApiError | null>(null)
  const [mobileNav, setMobileNav] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [clockNow, setClockNow] = useState(() => new Date())
  const [settingsOpen, setSettingsOpen] = useState(false)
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
    const clock = window.setInterval(() => setClockNow(new Date()), 30_000)
    return () => window.clearInterval(clock)
  }, [])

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

  const completed = tasks.filter(task => task.done).length
  const openTasks = tasks.filter(task => !task.done)
  const today = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())

  function toggleTask(id: number) {
    setTasks(current => current.map(task => task.id === id ? { ...task, done: !task.done } : task))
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

  function startNewConversation() {
    if (thinking) return
    setChat([])
    setChatError(null)
    setMessage('')
    messageInputRef.current?.focus()
  }

  async function handleSignOut() {
    setLogoutError('')
    try {
      await signOut()
    } catch (error) {
      setLogoutError(error instanceof Error ? error.message : 'Could not sign out. Please try again.')
    }
  }

  const nav: { label: NavItem; icon: typeof LayoutDashboard }[] = [
    { label: 'Overview', icon: LayoutDashboard },
    { label: 'Calendar', icon: CalendarDays },
    { label: 'My tasks', icon: ListTodo },
    { label: 'Notes', icon: StickyNote },
    { label: 'Files', icon: Folder },
    { label: 'Browser', icon: Globe2 },
    { label: 'Courses', icon: GraduationCap },
  ]

  const nav: { label: NavItem; icon: typeof LayoutDashboard }[] = [
    { label: 'Overview', icon: Sparkles },
    { label: 'Calendar', icon: CalendarDays },
    { label: 'My tasks', icon: ListTodo },
    { label: 'Notes', icon: StickyNote },
    { label: 'Files', icon: Folder },
    { label: 'Browser', icon: Globe2 },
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
          <button className="nav-item dock-settings" onClick={() => setSettingsOpen(true)} aria-label="Open settings"><Settings size={19}/><span>Settings</span></button>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note"><Sparkles size={15}/><p>Think clearly.<br/><strong>Move with intention.</strong></p></div>
          <button className="nav-item settings-link" onClick={() => setSettingsOpen(true)}><Settings size={17}/><span>Appearance</span></button>
          <button className="nav-item signout-link" onClick={() => void handleSignOut()}><LogOut size={17}/><span>Sign out</span></button>
          {logoutError && <p className="logout-error" role="alert">{logoutError}</p>}
          <div className="profile"><div className="avatar">{user.email?.slice(0, 1).toUpperCase() ?? 'S'}</div><div><strong>{user.email ?? 'Student account'}</strong><small>Personal workspace</small></div></div>
        </div>
      </aside>

      {mobileNav && <button className="mobile-scrim" onClick={() => setMobileNav(false)} aria-label="Close navigation"/>}

      <main className="main-area">
        <header className="topbar desktop-topbar">
          <div className="topbar-left desktop-menu-wrap">
            <button className="desktop-menu-button" onClick={() => setMenuOpen(open => !open)} aria-label="Toggle desktop menu" aria-expanded={menuOpen}><Menu size={19}/></button>
            <div className="desktop-location"><span>04</span><strong>{active === 'Overview' ? 'DESKTOP HOME' : active.toUpperCase()}</strong></div>
            {menuOpen && <div className="desktop-menu-panel" role="menu">
              <div className="desktop-menu-heading">LEON WORKSPACE</div>
              <button role="menuitem" onClick={() => { setActive('Courses'); setMenuOpen(false) }}><GraduationCap size={16}/> Courses</button>
              <button role="menuitem" onClick={() => { setSettingsOpen(true); setMenuOpen(false) }}><Settings size={16}/> Settings</button>
              <button role="menuitem" onClick={() => { setMenuOpen(false); void handleSignOut() }}><LogOut size={16}/> Sign out</button>
              {logoutError && <p className="logout-error" role="alert">{logoutError}</p>}
            </div>}
          </div>
          <div className="desktop-clock" aria-label="Current local date and time">
            <span>{new Intl.DateTimeFormat('en-CA', { weekday: 'short', month: 'short', day: 'numeric' }).format(clockNow).toUpperCase()}</span>
            <strong>{new Intl.DateTimeFormat('en-CA', { hour: '2-digit', minute: '2-digit' }).format(clockNow)}</strong>
          </div>
        </header>

        <div className={`content ${active === 'Overview' ? 'desktop-home-content' : ''}`}>
          {active === 'Overview' && (
            <>
              <section className="welcome-row">
                <div><div className="eyebrow">{today.toUpperCase()} <span className="eyebrow-divider">/</span> YOUR ACADEMIC SPACE</div><h1>Clarity for what comes next.</h1></div>
                <div className="date-chip"><CalendarDays size={15}/>{today}</div>
              </section>

              <section className="command-stage leon-stage" aria-labelledby="leon-heading">
                <div className="command-copy">
                  <div className="assistant-label"><span className="status-pulse"/> LEON <span className="label-divider">/</span> YOUR ACADEMIC INTELLIGENCE</div>
                  <div className="leon-heading-row">
                    <div><h2 id="leon-heading">I’m LEON.<br/><em>Let’s think clearly.</em></h2>
                      <p>I’m here to help you reason through what’s next. Tell me what’s on your mind.</p></div>
                    <button className="new-conversation" onClick={startNewConversation} disabled={thinking} aria-label="Start a new conversation"><RotateCcw size={14}/><span>New chat</span></button>
                  </div>
                  <div className="leon-transcript" role="log" aria-live="polite" aria-relevant="additions text" aria-label="Conversation with LEON">
                    {chat.length === 0 && <div className="leon-welcome"><Sparkles size={16}/><p>What would you like to work through? I don’t yet have access to your courses, tasks, or calendar—so I’ll stick to the context you share here.</p></div>}
                    {chat.map(turn => (
                      <article key={turn.id} className={`chat-turn ${turn.role} ${turn.state}`}>
                        <div className="chat-turn-meta"><span>{turn.role === 'assistant' ? 'LEON' : 'YOU'}</span>{turn.state === 'sending' && <small>Sending…</small>}{turn.state === 'failed' && <small>Not delivered</small>}</div>
                        <p>{turn.content}</p>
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
                    <button type="submit" aria-label="Send message" disabled={thinking || !message.trim()}>{thinking ? <LoaderCircle className="thinking-spinner" size={17}/> : <Send size={16}/>}</button>
                  </form>
                  <div className="leon-footer"><span>ENTER TO SEND</span><span className="footer-divider">·</span><span>YOUR ACADEMIC DATA IS NOT CONNECTED YET</span></div>
                </div>
                <div
                  className={`assistant-visual ${thinking ? 'is-thinking' : responding ? 'is-responding' : 'is-idle'}`}
                  data-state={thinking ? 'thinking' : responding ? 'responding' : 'idle'}
                  aria-hidden="true"
                >
                  <div className="celestial-haze"/>
                  <img className="celestial-portrait" src="/leon/opening-screen.svg" alt="" />
                  <div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="orbit orbit-three"/>
                  <div className="particle-field"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div>
                  <div className="visual-caption"><span>LEON</span><small>{thinking ? 'PROCESSING' : responding ? 'RESPONDING' : 'PRESENT'}</small></div>
                </div>
              </section>

              <section className="signal-strip" aria-label="Workspace signals">
                <div className="signal-item"><span className="signal-label">OPEN TASKS</span><strong>{openTasks.length.toString().padStart(2, '0')}</strong><span className="signal-foot">in your workspace</span></div>
                <div className="signal-separator"/>
                <div className="signal-item"><span className="signal-label">COMPLETED</span><strong>{completed.toString().padStart(2, '0')}</strong><span className="signal-foot">marked complete</span></div>
                <div className="signal-separator"/>
                <div className="signal-item focus-signal"><span className="signal-label">FOCUS SIGNAL</span><div className="signal-wave"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div><span className="signal-foot">Build momentum, one step at a time</span></div>
                <div className="signal-status"><Activity size={14}/><span>LOCAL PREVIEW</span></div>
              </section>

              <section className="workload-section">
                <div className="section-heading">
                  <div><div className="eyebrow">IN YOUR ORBIT</div><h2>Priority tasks</h2></div>
                  <button className="text-button" onClick={() => setActive('My tasks')}>All tasks <ArrowRight size={14}/></button>
                </div>
                <div className="workload-layout">
                  <div className="task-stream">
                    {tasks.map((task, index) => (
                      <div className={`task-row ${task.done ? 'task-done' : ''}`} key={task.id}>
                        <span className="task-index">0{index + 1}</span>
                        <button className={`task-check ${task.done ? 'checked' : ''}`} onClick={() => toggleTask(task.id)} aria-label={task.done ? 'Mark incomplete' : 'Mark complete'}>{task.done && <Check size={12}/>}</button>
                        <div className="task-main"><strong>{task.title}</strong><small>{task.course}</small></div>
                        <span className={`task-due ${task.due === 'Today' ? 'due-now' : ''}`}><Clock3 size={12}/>{task.due}</span>
                        <span className={`priority ${task.priority.toLowerCase()}`}>{task.priority}</span>
                      </div>
                    ))}
                    <button className="add-task" onClick={() => setActive('My tasks')}><Plus size={15}/> Add a task</button>
                  </div>
                  <aside className="next-step">
                    <div className="next-step-top"><span className="eyebrow">A GENTLE NUDGE</span><span className="nudge-icon"><Sparkles size={15}/></span></div>
                    <p>Start with one thing. Give it your attention, and let the rest wait for a moment.</p>
                    <button onClick={() => setActive('My tasks')}>Find your next step <ArrowRight size={14}/></button>
                  </aside>
                </div>
              </section>
              <div className="bottom-note"><CircleHelp size={14}/><span>LEON can converse with you, but cannot yet read your courses, assignments, tasks, or calendar.</span></div>
            </>
          )}

          {active === 'My tasks' && (
            <section className="page-section">
              <div className="eyebrow">STAY ON TOP OF YOUR WORK</div><h1>My tasks</h1><p className="muted">A simple starting point for your academic workload.</p>
              <div className="panel task-page-panel">
                {tasks.map(task => <div className={`task-row ${task.done ? 'task-done' : ''}`} key={task.id}><button className={`task-check ${task.done ? 'checked' : ''}`} onClick={() => toggleTask(task.id)} aria-label={task.done ? 'Mark incomplete' : 'Mark complete'}>{task.done && <Check size={12}/>}</button><div className="task-main"><strong>{task.title}</strong><small>{task.course} · Due {task.due}</small></div><span className={`priority ${task.priority.toLowerCase()}`}>{task.priority}</span></div>)}
                <p className="muted small-note">Sample tasks only. Persistent task creation will be connected to the database in a later milestone.</p>
              </div>
            </section>
          )}

          {active === 'Calendar' && user && <CalendarPage userId={user.id} />}
          {active === 'Notes' && <section className="page-section"><div className="eyebrow">YOUR KNOWLEDGE SPACE</div><h1>Notes</h1><p className="muted">A quiet place for ideas, lecture notes, and things worth remembering.</p><div className="empty-panel"><StickyNote size={26}/><h2>Your notes space is ready to take shape.</h2><p>Note creation and organization will be connected in a later milestone.</p></div></section>}
          {active === 'Files' && <section className="page-section"><div className="eyebrow">YOUR PERSONAL LIBRARY</div><h1>Files</h1><p className="muted">Keep course materials and important documents within reach.</p><div className="empty-panel"><Folder size={26}/><h2>Your library is waiting.</h2><p>File upload and organization will be added in a later milestone.</p></div></section>}
          {active === 'Browser' && <section className="page-section"><div className="eyebrow">YOUR RESEARCH SPACE</div><h1>Browser</h1><p className="muted">A focused space for research and the resources you use.</p><div className="empty-panel"><Globe2 size={26}/><h2>Research tools are coming next.</h2><p>LEON will provide a dedicated place for your academic research workflow.</p></div></section>}
          {active === 'Courses' && <section className="page-section"><div className="eyebrow">YOUR ACADEMIC CONTEXT</div><h1>Courses</h1><p className="muted">LEON will organize information from your university courses here.</p><div className="empty-panel"><GraduationCap size={26}/><h2>No courses connected.</h2><p>Course connections will be added after the core account and data foundations.</p></div></section>}
        </div>
      </main>

      {settingsOpen && (
        <div className="settings-backdrop" onClick={() => setSettingsOpen(false)}>
          <section className="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={event => event.stopPropagation()}>
            <div className="settings-heading"><div><div className="eyebrow">PERSONALIZE YOUR SPACE</div><h2 id="settings-title">Appearance</h2></div><button className="icon-button" onClick={() => setSettingsOpen(false)} aria-label="Close appearance settings"><X size={18}/></button></div>
            <div className="settings-group"><span className="settings-label">COLOR MODE</span><div className="theme-options">
              {([{ value: 'system', label: 'System', icon: Command }, { value: 'light', label: 'Light', icon: Sun }, { value: 'dark', label: 'Dark', icon: Moon }] as const).map(({ value, label, icon: Icon }) => <button key={value} className={`theme-option ${theme === value ? 'selected' : ''}`} onClick={() => setTheme(value)} aria-pressed={theme === value}><Icon size={16}/>{label}</button>)}
            </div></div>
            <div className="settings-group"><span className="settings-label">ACCENT COLOR</span><div className="accent-options">
              {accents.map(color => <button key={color.value} className={`accent-swatch ${accent.toLowerCase() === color.value ? 'selected' : ''}`} style={{ '--swatch': color.value } as CSSProperties} onClick={() => setAccent(color.value)} aria-label={`${color.name} accent`} aria-pressed={accent.toLowerCase() === color.value}/>)}
              <label className="custom-accent" title="Choose a custom accent color"><input type="color" value={accent} onChange={event => setAccent(event.target.value)} aria-label="Choose custom accent color"/><span>Custom</span></label>
            </div></div>
            <div className="settings-group"><span className="settings-label">LEON INTRODUCTION</span><button className="theme-option" onClick={() => { setSettingsOpen(false); sessionStorage.removeItem('leon-intro-seen'); setIntroVisible(true) }}><Sparkles size={16}/> Replay cinematic introduction</button><p className="settings-footnote">Learning Engine for Organization and Navigation.</p></div>
            <p className="settings-footnote">Your preferences are saved on this device.</p>
          </section>
        </div>
      )}
    </div>
  )
}

export default App
