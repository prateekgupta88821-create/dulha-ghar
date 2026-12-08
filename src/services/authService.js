import { BRAND_CONFIG } from '../config/brand'
import { supabase } from '../lib/supabaseClient'

const DEFAULT_ERROR_MESSAGE = 'Something went wrong. Please try again.'

/**
 * Translate raw Supabase Auth / Postgres errors into clear, safe user messages.
 * @param {unknown} error
 * @returns {Error}
 */
export function mapAuthError(error) {
  const code = error?.code ?? ''
  const message = (error?.message ?? '').toLowerCase()

  if (code === 'invalid_credentials' || message.includes('invalid login credentials')) {
    return new Error('Incorrect email or password. Please check your details and try again.')
  }
  if (code === 'email_not_confirmed' || message.includes('email not confirmed')) {
    const err = new Error('Please verify your email address before signing in.')
    err.code = 'EMAIL_NOT_CONFIRMED'
    return err
  }
  if (code === 'user_already_exists' || message.includes('already registered')) {
    return new Error('An account with this email address already exists. Please sign in instead.')
  }
  if (message.includes('mobile') || message.includes('database error saving new user')) {
    return new Error('This email or mobile number is already registered, or your details could not be saved.')
  }
  if (code === 'over_email_send_rate_limit' || message.includes('rate limit')) {
    return new Error(
      "Email sending rate limit reached. Supabase's default mailer allows only 2 emails per hour — please wait and try again, or connect Custom SMTP in Supabase Authentication settings."
    )
  }
  if (code === 'otp_expired' || message.includes('expired') || message.includes('invalid token')) {
    return new Error('This verification or reset link has expired or is invalid. Please request a new one.')
  }
  if (code === 'same_password' || message.includes('different from the old password')) {
    return new Error('Your new password must be different from your previous password.')
  }
  if (code === 'weak_password') {
    return new Error('Password does not meet security requirements.')
  }

  return new Error(error?.message || DEFAULT_ERROR_MESSAGE)
}

/**
 * Fetch the authenticated user's profile from the RLS-protected `profiles` table.
 * Role and activation status are always read from the database, never trusted from client input.
 * @param {string} userId
 */
export async function fetchUserProfile(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, member_code, full_name, email, mobile_number, role, is_active, created_at')
    .eq('id', userId)
    .single()

  if (error) {
    throw new Error('Unable to load your showroom profile. Please sign in again.')
  }

  return data
}

/**
 * Register a new customer account via Supabase Auth.
 * The `on_auth_user_created` database trigger creates the `profiles` row with role = 'customer'.
 */
export async function registerCustomer({
  fullName,
  email,
  mobileNumber,
  password,
}) {
  const normalizedEmail = email.trim().toLowerCase()
  const emailRedirectTo = `${window.location.origin}/auth/callback`

  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password,
    options: {
      emailRedirectTo,
      data: {
        full_name: fullName.trim(),
        mobile_number: mobileNumber.trim(),
      },
    },
  })

  if (error) {
    throw mapAuthError(error)
  }

  // Supabase returns empty identities when email already exists and confirmation is enabled
  if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('An account with this email address already exists. Please sign in instead.')
  }

  return {
    user: data.user,
    session: data.session,
    requiresEmailVerification: !data.session,
  }
}

/**
 * Sign in and verify the user's trusted database role & active status.
 * @param {{ email: string, password: string, expectedRoles?: string[] }} params
 */
export async function loginWithPortalRole({
  email,
  password,
  expectedRoles = ['customer'],
}) {
  const normalizedEmail = email.trim().toLowerCase()

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password,
  })

  if (error) {
    throw mapAuthError(error)
  }

  const user = data?.user
  if (!user) {
    throw new Error('Sign in failed. Please try again.')
  }

  if (!user.email_confirmed_at) {
    await supabase.auth.signOut()
    const unverifiedErr = new Error('Please verify your email address before signing in.')
    unverifiedErr.code = 'EMAIL_NOT_CONFIRMED'
    throw unverifiedErr
  }

  let profile
  try {
    profile = await fetchUserProfile(user.id)
  } catch (profileErr) {
    await supabase.auth.signOut()
    throw profileErr
  }

  if (!profile?.is_active) {
    await supabase.auth.signOut()
    throw new Error(
      `Your ${BRAND_CONFIG.shopName} account is currently inactive. Please contact the showroom.`
    )
  }

  if (!expectedRoles.includes(profile.role)) {
    await supabase.auth.signOut()
    if (expectedRoles.includes('customer')) {
      throw new Error(
        'This login is for customers only. Please use the Staff or Admin login portal.'
      )
    }
    throw new Error(
      `Access denied. This portal is restricted to authorized ${BRAND_CONFIG.shopName} staff and owners.`
    )
  }

  return {
    session: data.session,
    user,
    profile,
  }
}

/**
 * Resend email verification link after signup or failed verification.
 * @param {string} email
 */
export async function resendVerificationEmail(email) {
  const normalizedEmail = email.trim().toLowerCase()
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: normalizedEmail,
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  })

  if (error) {
    throw mapAuthError(error)
  }
}

/**
 * Send password recovery link redirecting securely to /reset-password.
 * @param {string} email
 */
export async function requestPasswordReset(email) {
  const normalizedEmail = email.trim().toLowerCase()
  const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
    redirectTo: `${window.location.origin}/reset-password`,
  })

  if (error) {
    throw mapAuthError(error)
  }
}

/**
 * Exchange PKCE auth code or verify OTP token_hash from email callback URLs.
 */
export async function completeAuthCallback({ code, tokenHash, type }) {
  if (!supabase) {
    throw new Error('Authentication client is not initialized.')
  }

  // When detectSessionInUrl: true is active, Supabase may already have exchanged the PKCE code.
  const { data: currentSessionData, error: sessionErr } =
    await supabase.auth.getSession()
  if (!sessionErr && currentSessionData?.session?.user && !tokenHash) {
    return currentSessionData
  }

  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code)
    if (error) {
      // Check once more in case another listener completed the exchange concurrently
      const { data: fallbackData } = await supabase.auth.getSession()
      if (fallbackData?.session?.user) {
        return fallbackData
      }
      throw mapAuthError(error)
    }
    return data
  }

  if (tokenHash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type,
    })
    if (error) {
      throw mapAuthError(error)
    }
    return data
  }

  if (sessionErr) {
    throw mapAuthError(sessionErr)
  }
  return currentSessionData
}

/**
 * Update the authenticated user's password during password recovery.
 * @param {string} newPassword
 */
export async function updateAccountPassword(newPassword) {
  const { data, error } = await supabase.auth.updateUser({
    password: newPassword,
  })

  if (error) {
    throw mapAuthError(error)
  }

  return data
}

/**
 * Sign out the current authenticated session.
 */
export async function signOutAccount() {
  const { error } = await supabase.auth.signOut()
  if (error) {
    throw mapAuthError(error)
  }
}
