import { BRAND_CONFIG } from '../config/brand'

/**
 * Placeholder authentication service structured for future Supabase integration.
 * Do not implement fake authentication or store passwords in localStorage.
 */

const NOT_CONNECTED_DELAY_MS = 350

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Register a new customer account for Dulha Ghar Gift Club.
 * Future integration: replace with `supabase.auth.signUp(...)` and profile insert.
 * @param {{ fullName: string, email: string, mobileNumber: string, password: string }} payload
 */
export async function registerCustomer(payload) {
  const { fullName, email, mobileNumber } = payload
  void fullName
  void email
  void mobileNumber

  await wait(NOT_CONNECTED_DELAY_MS)
  throw new Error(
    `Registration service is not connected yet. Connect Supabase Auth to create live ${BRAND_CONFIG.loyaltyProgramName} accounts.`
  )
}

/**
 * Sign in a customer, staff member, or admin user.
 * Future integration: replace with `supabase.auth.signInWithPassword(...)`.
 * @param {{ email: string, password: string, rememberMe: boolean, role?: string }} payload
 */
export async function loginCustomer(payload) {
  const { email, rememberMe, role } = payload
  void email
  void rememberMe
  void role

  await wait(NOT_CONNECTED_DELAY_MS)
  throw new Error(
    `Login service is not connected yet. Connect Supabase Auth to sign in to ${BRAND_CONFIG.shopName}.`
  )
}

/**
 * Send a password reset link to the member's email.
 * Future integration: replace with `supabase.auth.resetPasswordForEmail(...)`.
 * @param {string} email
 */
export async function requestPasswordReset(email) {
  void email

  await wait(NOT_CONNECTED_DELAY_MS)
  throw new Error(
    'Password reset is not connected yet. Connect Supabase Auth to send recovery emails.'
  )
}
