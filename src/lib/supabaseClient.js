import { createClient } from '@supabase/supabase-js'

const SUPABASE_SERVICE_PATH_SUFFIX =
  /(?:\/(?:rest|auth|storage|functions|realtime|graphql)\/v\d+)+\/?$/i

/**
 * Normalize `VITE_SUPABASE_URL` by trimming whitespace/quotes and stripping
 * accidental Supabase service paths (such as `/rest/v1` or `/auth/v1`) so
 * `createClient()` receives only the project base URL.
 * @param {string | undefined | null} rawUrl
 * @returns {string}
 */
export function normalizeSupabaseUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return ''
  const cleaned = rawUrl.trim().replace(/^['"]+|['"]+$/g, '').trim()
  if (!cleaned) return ''

  try {
    const parsed = new URL(cleaned)
    if (
      parsed.hostname.endsWith('.supabase.co') ||
      parsed.hostname.endsWith('.supabase.in')
    ) {
      return parsed.origin
    }

    const strippedPath = parsed.pathname
      .replace(SUPABASE_SERVICE_PATH_SUFFIX, '')
      .replace(/\/+$/, '')
    return `${parsed.origin}${strippedPath}`
  } catch {
    return cleaned
      .replace(SUPABASE_SERVICE_PATH_SUFFIX, '')
      .replace(/\/+$/, '')
  }
}

export function normalizeSupabaseKey(rawKey) {
  if (typeof rawKey !== 'string') return ''
  return rawKey.trim().replace(/^['"]+|['"]+$/g, '').trim()
}

/**
 * Return non-sensitive Supabase URL diagnostics (presence and hostname only).
 * @param {string | undefined | null} url
 * @returns {{ hasUrl: boolean, hostname: string | null }}
 */
export function getSupabaseDiagnostics(url = supabaseUrl) {
  if (!url) {
    return { hasUrl: false, hostname: null }
  }
  try {
    return { hasUrl: true, hostname: new URL(url).hostname }
  } catch {
    return { hasUrl: true, hostname: null }
  }
}

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {}
const rawSupabaseUrl = env.VITE_SUPABASE_URL
const supabaseUrl = normalizeSupabaseUrl(rawSupabaseUrl)
const supabaseKey = normalizeSupabaseKey(
  env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY
)

if (typeof window !== 'undefined') {
  console.info('[Supabase] Client diagnostics:', getSupabaseDiagnostics(supabaseUrl))
  if (rawSupabaseUrl && supabaseUrl && rawSupabaseUrl.trim() !== supabaseUrl) {
    console.warn(
      '[Supabase] Normalized extra path/formatting from VITE_SUPABASE_URL; set only the base project origin URL.'
    )
  }
  if (!supabaseUrl || !supabaseKey) {
    throw new Error(
      'Missing Supabase environment variables. Check VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.'
    )
  }
}

const memoryStorage = new Map()

/**
 * Custom storage adapter backed by sessionStorage (with in-memory fallback if storage
 * is restricted) so auth tokens persist cleanly without touching localStorage.
 */
const sessionOnlyStorage = {
  getItem: (key) => {
    try {
      return window.sessionStorage.getItem(key)
    } catch {
      return memoryStorage.get(key) ?? null
    }
  },
  setItem: (key, value) => {
    try {
      window.sessionStorage.setItem(key, value)
    } catch {
      memoryStorage.set(key, value)
    }
  },
  removeItem: (key) => {
    try {
      window.sessionStorage.removeItem(key)
    } catch {
      memoryStorage.delete(key)
    }
  },
}

export const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey, {
        auth: {
          storage: sessionOnlyStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
        },
      })
    : null
