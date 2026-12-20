import {
  createContext, useCallback, useContext, useEffect, useMemo, useState,
  type ReactNode
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { getSupabaseClient, isSupabaseConfigured, supabaseConfigError } from '../lib/supabase'

type SignUpResult = 'signed_in' | 'confirmation_required' | 'possible_duplicate'

type AuthContextValue = {
  user: User | null
  session: Session | null
  loading: boolean
  isConfigured: boolean
  initializationError: string | null
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<SignUpResult>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)
const supabase = isSupabaseConfigured ? getSupabaseClient() : null

function authErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) {
    return 'Authentication could not be completed. Please try again.'
  }

  const code = 'code' in error && typeof error.code === 'string' ? error.code : ''
  if (code === 'invalid_credentials') {
    return 'Email or password is incorrect. Check your details and try again.'
  }
  if (code === 'email_not_confirmed') {
    return 'Please confirm your email address before signing in.'
  }
  if (code === 'user_already_exists' || code === 'email_exists') {
    return 'An account may already use this email. Try signing in instead.'
  }
  if (/already registered|already exists|email.*exists/i.test(error.message)) {
    return 'An account may already use this email. Try signing in instead.'
  }
  if (code === 'weak_password') {
    return 'Choose a stronger password and try again.'
  }
  if (/fetch|network|timeout|load failed/i.test(error.message) || error.name === 'AuthRetryableFetchError') {
    return 'Could not reach Supabase. Check your internet connection and try again.'
  }

  return error.message || 'Authentication could not be completed. Please try again.'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [initializationError, setInitializationError] = useState<string | null>(supabaseConfigError)

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    let active = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession)
        setInitializationError(null)
        setLoading(false)
      }
    })

    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return
      if (error) setInitializationError(authErrorMessage(error))
      setSession(data.session)
      setLoading(false)
    }).catch(error => {
      if (!active) return
      setInitializationError(authErrorMessage(error))
      setLoading(false)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error(supabaseConfigError ?? 'Supabase is not configured.')
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
    } catch (error) {
      throw new Error(authErrorMessage(error))
    }
  }, [])

  const signUp = useCallback(async (email: string, password: string): Promise<SignUpResult> => {
    if (!supabase) throw new Error(supabaseConfigError ?? 'Supabase is not configured.')
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      })
      if (error) throw error
      if (data.user?.identities?.length === 0) return 'possible_duplicate'
      return data.session ? 'signed_in' : 'confirmation_required'
    } catch (error) {
      throw new Error(authErrorMessage(error))
    }
  }, [])

  const signOut = useCallback(async () => {
    if (!supabase) throw new Error(supabaseConfigError ?? 'Supabase is not configured.')
    try {
      const { error } = await supabase.auth.signOut()
      if (error) throw error
    } catch (error) {
      throw new Error(authErrorMessage(error))
    }
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    user: session?.user ?? null,
    session,
    loading,
    isConfigured: isSupabaseConfigured,
    initializationError,
    signIn,
    signUp,
    signOut,
  }), [session, loading, initializationError, signIn, signUp, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider.')
  return context
}
