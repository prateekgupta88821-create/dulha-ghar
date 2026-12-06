import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { fetchUserProfile, signOutAccount } from '../services/authService'
import { AuthContext } from './authContextValue'

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [isRecoveryMode, setIsRecoveryMode] = useState(false)
  const [sessionExpired, setSessionExpired] = useState(false)

  const clearAuthState = useCallback(() => {
    setSession(null)
    setUser(null)
    setProfile(null)
    setIsRecoveryMode(false)
  }, [])

  const syncProfileForUser = useCallback(
    async (authUser) => {
      if (!authUser) {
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
    let mounted = true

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
    } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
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
      await syncProfileForUser(nextSession.user)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [clearAuthState, syncProfileForUser])

  const signOut = useCallback(async () => {
    await signOutAccount()
    clearAuthState()
    setSessionExpired(false)
  }, [clearAuthState])

  const refreshProfile = useCallback(async () => {
    if (!user) return null
    return syncProfileForUser(user)
  }, [user, syncProfileForUser])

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
    refreshProfile,
    signOut,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
