import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { fetchUserProfile, signOutAccount } from '../services/authService'
import { AuthContext } from './authContextValue'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [isLoading, setIsLoading] = useState(() => Boolean(supabase))
  const [isRecoveryMode, setIsRecoveryMode] = useState(false)
  const [sessionExpired, setSessionExpired] = useState(false)

  const clearAuthState = useCallback(() => {
    setSession(null)
    setUser(null)
    setProfile(null)
    setIsRecoveryMode(false)
  }, [])

  const applyAuthenticatedSession = useCallback(
    ({ session: nextSession, user: nextUser, profile: nextProfile }) => {
      if (!nextSession || !nextUser || !nextProfile?.is_active) {
        clearAuthState()
        return null
      }
      setSession(nextSession)
      setUser(nextUser)
      setProfile(nextProfile)
      setSessionExpired(false)
      setIsLoading(false)
      return nextProfile
    },
    [clearAuthState]
  )

  const syncProfileForUser = useCallback(
    async (authUser) => {
      if (!authUser || !supabase) {
        setProfile(null)
        return null
      }

      try {
        const dbProfile = await fetchUserProfile(authUser.id)
        if (!dbProfile?.is_active) {
          await supabase.auth.signOut()
          clearAuthState()
          return null
        }
        setProfile(dbProfile)
        return dbProfile
      } catch {
        setProfile(null)
        return null
      }
    },
    [clearAuthState]
  )

  useEffect(() => {
    if (!supabase) {
      return undefined
    }

    let mounted = true
    let deferredSyncTimer = null

    const initializeSession = async () => {
      try {
        const {
          data: { session: currentSession },
          error: sessionError,
        } = await supabase.auth.getSession()

        if (sessionError || !currentSession) {
          if (mounted) {
            clearAuthState()
          }
          return
        }

        // Verify token validity against Supabase Auth server (catches expired/revoked tokens)
        const {
          data: { user: verifiedUser },
          error: userError,
        } = await supabase.auth.getUser()

        if (userError || !verifiedUser) {
          await supabase.auth.signOut()
          if (mounted) {
            clearAuthState()
            setSessionExpired(true)
          }
          return
        }

        if (mounted) {
          setSession(currentSession)
          setUser(verifiedUser)
          setSessionExpired(false)
          await syncProfileForUser(verifiedUser)
        }
      } catch {
        if (mounted) {
          clearAuthState()
        }
      } finally {
        if (mounted) {
          setIsLoading(false)
        }
      }
    }

    initializeSession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return

      if (event === 'PASSWORD_RECOVERY') {
        setIsRecoveryMode(true)
      }

      if (event === 'SIGNED_OUT') {
        clearAuthState()
        return
      }

      if (!nextSession?.user) {
        clearAuthState()
        return
      }

      setSession(nextSession)
      setUser(nextSession.user)
      setSessionExpired(false)

      // Defer Supabase data queries outside the GoTrue auth lock to prevent deadlocks
      if (deferredSyncTimer) {
        clearTimeout(deferredSyncTimer)
      }
      const nextUser = nextSession.user
      deferredSyncTimer = setTimeout(() => {
        if (mounted) {
          syncProfileForUser(nextUser)
        }
      }, 0)
    })

    return () => {
      mounted = false
      if (deferredSyncTimer) {
        clearTimeout(deferredSyncTimer)
      }
      subscription.unsubscribe()
    }
  }, [clearAuthState, syncProfileForUser])

  const signOut = useCallback(async () => {
    await signOutAccount()
    clearAuthState()
    setSessionExpired(false)
  }, [clearAuthState])

  const refreshProfile = useCallback(
    async (overrideUser = null) => {
      if (overrideUser) {
        return syncProfileForUser(overrideUser)
      }
      if (!supabase) return null
      const {
        data: { user: currentUser },
      } = await supabase.auth.getUser()
      if (currentUser) {
        setUser(currentUser)
        return syncProfileForUser(currentUser)
      }
      if (user) {
        return syncProfileForUser(user)
      }
      return null
    },
    [user, syncProfileForUser]
  )

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false)
  }, [])

  const value = {
    session,
    user,
    profile,
    role: profile?.role ?? null,
    isAuthenticated: Boolean(session && user && profile?.is_active),
    isEmailVerified: Boolean(user?.email_confirmed_at),
    isLoading,
    isRecoveryMode,
    sessionExpired,
    clearSessionExpired,
    applyAuthenticatedSession,
    refreshProfile,
    signOut,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
