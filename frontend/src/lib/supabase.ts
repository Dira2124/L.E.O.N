import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim()

function getConfigurationError(): string | null {
  const missingVariables: string[] = []
  if (!supabaseUrl) missingVariables.push('VITE_SUPABASE_URL')
  if (!publishableKey) missingVariables.push('VITE_SUPABASE_PUBLISHABLE_KEY')

  if (missingVariables.length > 0) {
    return `Supabase is not configured. Set ${missingVariables.join(' and ')} in frontend/.env.local (copy frontend/.env.example), then restart the Vite dev server.`
  }

  if (supabaseUrl) {
    try {
      const parsedUrl = new URL(supabaseUrl)
      if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
        return 'Supabase URL must use https:// (or http:// for local development).'
      }
    } catch {
      return 'VITE_SUPABASE_URL is not a valid URL. Check frontend/.env.local.'
    }
  }

  return null
}

let client: SupabaseClient | null = null
let initializationError = getConfigurationError()

if (supabaseUrl && publishableKey && !initializationError) {
  try {
    client = createClient(supabaseUrl, publishableKey)
  } catch (error) {
    initializationError = `Could not initialize Supabase. Check the URL and publishable key in frontend/.env.local. ${error instanceof Error ? error.message : ''}`.trim()
  }
}

export const isSupabaseConfigured = client !== null
export const supabaseConfigError = initializationError

export function getSupabaseClient(): SupabaseClient {
  if (!client) {
    throw new Error(supabaseConfigError ?? 'Supabase client is unavailable.')
  }

  return client
}
