import { useState, type FormEvent } from 'react'
import { ArrowRight, LockKeyhole, Mail, Sparkles } from 'lucide-react'
import { useAuth } from './AuthContext'

type Mode = 'sign_in' | 'sign_up'

export function AuthScreen() {
  const { initializationError, isConfigured, signIn, signUp } = useAuth()
  const [mode, setMode] = useState<Mode>('sign_in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [message, setMessage] = useState('')
  const [isError, setIsError] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage('')
    setIsError(false)

    if (mode === 'sign_up' && password !== confirmPassword) {
      setIsError(true)
      setMessage('Passwords do not match.')
      return
    }

    setSubmitting(true)
    try {
      if (mode === 'sign_in') {
        await signIn(email.trim(), password)
        setMessage('Signed in. Opening your workspace…')
      } else {
        const result = await signUp(email.trim(), password)
        if (result === 'confirmation_required') {
          setMessage('Check your inbox for a confirmation link. Your workspace will be ready after you confirm your email.')
        } else if (result === 'possible_duplicate') {
          setIsError(true)
          setMessage('An account may already use this email. Try signing in instead.')
        } else {
          setMessage('Account created. Opening your workspace…')
        }
      }
    } catch (error) {
      setIsError(true)
      setMessage(error instanceof Error ? error.message : 'Authentication could not be completed. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  function changeMode(nextMode: Mode) {
    setMode(nextMode)
    setMessage('')
    setIsError(false)
    setPassword('')
    setConfirmPassword('')
  }

  return (
    <main className="auth-shell">
      <div className="auth-ambient auth-ambient-one"/>
      <div className="auth-ambient auth-ambient-two"/>
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <div className="brand-mark">L</div>
          <div><strong>LEON</strong><small>LEARNING ENGINE</small></div>
        </div>
        <div className="auth-orbit" aria-hidden="true">
          <span className="auth-orbit-ring auth-ring-one"/>
          <span className="auth-orbit-ring auth-ring-two"/>
          <span className="auth-orbit-core"><Sparkles size={20}/></span>
        </div>
        <div className="auth-heading">
          <div className="eyebrow">YOUR ACADEMIC SPACE</div>
          <h1 id="auth-title">{mode === 'sign_in' ? 'Welcome back.' : 'Make space to grow.'}</h1>
          <p>{mode === 'sign_in' ? 'Sign in to pick up where you left off.' : 'Create your LEON account to get started.'}</p>
        </div>
        <div className="auth-tabs" role="tablist" aria-label="Account access">
          <button type="button" role="tab" aria-selected={mode === 'sign_in'} className={mode === 'sign_in' ? 'selected' : ''} onClick={() => changeMode('sign_in')}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === 'sign_up'} className={mode === 'sign_up' ? 'selected' : ''} onClick={() => changeMode('sign_up')}>Create account</button>
        </div>
        {initializationError && <div className="auth-message error" role="alert">{initializationError}</div>}
        <form className="auth-form" onSubmit={handleSubmit}>
          <label htmlFor="auth-email">Email address</label>
          <div className="auth-field"><Mail size={16}/><input id="auth-email" type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@university.edu" required disabled={!isConfigured || submitting}/></div>
          <label htmlFor="auth-password">Password</label>
          <div className="auth-field"><LockKeyhole size={16}/><input id="auth-password" type="password" autoComplete={mode === 'sign_in' ? 'current-password' : 'new-password'} value={password} onChange={event => setPassword(event.target.value)} placeholder="At least 6 characters" minLength={mode === 'sign_up' ? 6 : undefined} required disabled={!isConfigured || submitting}/></div>
          {mode === 'sign_up' && <>
            <label htmlFor="auth-confirm-password">Confirm password</label>
            <div className="auth-field"><LockKeyhole size={16}/><input id="auth-confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} placeholder="Enter your password again" minLength={6} required disabled={!isConfigured || submitting}/></div>
          </>}
          {message && <div className={`auth-message ${isError ? 'error' : 'success'}`} role={isError ? 'alert' : 'status'}>{message}</div>}
          <button className="auth-submit" type="submit" disabled={!isConfigured || submitting}>
            <span>{submitting ? 'Please wait…' : mode === 'sign_in' ? 'Sign in to LEON' : 'Create your account'}</span>
            <ArrowRight size={17}/>
          </button>
        </form>
        <p className="auth-footnote">Your learning space, thoughtfully organized.</p>
        <nav className="auth-legal-links" aria-label="Legal information"><a href="/privacy-policy.html">Privacy policy</a><a href="/terms-of-service.html">Terms of service</a><a href="/about.html">About LEON</a></nav>
      </section>
    </main>
  )
}
