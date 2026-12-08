import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, CheckCircle2 } from 'lucide-react'
import { BRAND_CONFIG } from '../config/brand'
import AuthCardLayout from '../components/auth/AuthCardLayout'
import ErrorMessage from '../components/common/ErrorMessage'
import FormInput from '../components/common/FormInput'
import LoadingSpinner from '../components/common/LoadingSpinner'
import { useAuth } from '../hooks/useAuth'
import {
  loginWithPortalRole,
  requestPasswordReset,
  resendVerificationEmail,
} from '../services/authService'
import { validateEmail, validateLoginPassword } from '../utils/validation'

const PORTAL_COPY = {
  customer: {
    eyebrow: 'Member Access',
    title: `Welcome Back to ${BRAND_CONFIG.shopName}`,
    subtitle: `Sign in to view your ${BRAND_CONFIG.loyaltyCardName}, check stamp milestones, and explore showroom gifts.`,
    heading: 'Sign in to your Gift Club account',
    subheading: `Use the email and password registered with ${BRAND_CONFIG.loyaltyProgramName}.`,
    expectedRoles: ['customer'],
  },
  staff: {
    eyebrow: 'Showroom Staff Access',
    title: `${BRAND_CONFIG.shopName} Staff Desk`,
    subtitle: `Sign in with your showroom staff credentials to verify purchases and issue ${BRAND_CONFIG.loyaltyCardName} stamps.`,
    heading: 'Staff portal sign in',
    subheading: 'Authorized showroom staff and owners only.',
    expectedRoles: ['staff', 'owner'],
  },
  admin: {
    eyebrow: 'Showroom Admin Access',
    title: `${BRAND_CONFIG.shopName} Admin & Staff`,
    subtitle: `Sign in with your authorized staff or owner credentials to manage ${BRAND_CONFIG.loyaltyProgramName}.`,
    heading: 'Admin & staff portal sign in',
    subheading: 'No public registration — authorized showroom accounts only.',
    expectedRoles: ['staff', 'owner'],
  },
}

function getRedirectTarget(role, fromState) {
  if (role === 'owner') {
    if (fromState?.pathname?.startsWith('/admin')) return fromState.pathname
    return '/admin'
  }
  if (role === 'staff') {
    if (fromState?.pathname?.startsWith('/staff')) return fromState.pathname
    return '/staff'
  }
  if (role === 'customer') {
    if (fromState?.pathname?.startsWith('/dashboard')) return fromState.pathname
    return '/dashboard'
  }
  return '/'
}

export default function LoginPage({ portalRole = 'customer' }) {
  const navigate = useNavigate()
  const location = useLocation()
  const {
    isAuthenticated,
    isEmailVerified,
    role,
    sessionExpired,
    clearSessionExpired,
    applyAuthenticatedSession,
    refreshProfile,
  } = useAuth()

  const copy = PORTAL_COPY[portalRole] ?? PORTAL_COPY.customer

  const [mode, setMode] = useState('login')
  const [values, setValues] = useState({
    email: '',
    password: '',
  })
  const [resetEmail, setResetEmail] = useState('')
  const [touched, setTouched] = useState({})
  const [errors, setErrors] = useState({})
  const [resetError, setResetError] = useState('')
  const [resetNotice, setResetNotice] = useState('')
  const [formError, setFormError] = useState('')
  const [needsVerification, setNeedsVerification] = useState(false)
  const [resendNotice, setResendNotice] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (isAuthenticated && isEmailVerified) {
    return <Navigate to={getRedirectTarget(role, location.state?.from)} replace />
  }

  const showSessionExpired =
    Boolean(sessionExpired || location.state?.sessionExpired) && !formError
  const showPasswordUpdated = Boolean(location.state?.passwordUpdated) && !formError

  const validateField = (fieldName, nextValues) => {
    if (fieldName === 'email') {
      return validateEmail(nextValues.email)
    }
    if (fieldName === 'password') {
      return validateLoginPassword(nextValues.password)
    }
    return ''
  }

  const handleChange = (event) => {
    const { name, value } = event.target
    const nextValues = { ...values, [name]: value }
    setValues(nextValues)
    setFormError('')
    setNeedsVerification(false)
    clearSessionExpired()

    if (touched[name]) {
      setErrors((prev) => ({
        ...prev,
        [name]: validateField(name, nextValues),
      }))
    }
  }

  const handleBlur = (event) => {
    const { name } = event.target
    setTouched((prev) => ({ ...prev, [name]: true }))
    setErrors((prev) => ({
      ...prev,
      [name]: validateField(name, values),
    }))
  }

  const handleLoginSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    setNeedsVerification(false)
    setResendNotice('')
    clearSessionExpired()

    setTouched({ email: true, password: true })
    const nextErrors = {
      email: validateEmail(values.email),
      password: validateLoginPassword(values.password),
    }
    setErrors(nextErrors)

    if (nextErrors.email || nextErrors.password) {
      return
    }

    setIsSubmitting(true)
    try {
      const result = await loginWithPortalRole({
        email: values.email,
        password: values.password,
        expectedRoles: copy.expectedRoles,
      })
      setValues((prev) => ({ ...prev, password: '' }))
      if (applyAuthenticatedSession) {
        applyAuthenticatedSession(result)
      } else {
        await refreshProfile(result.user)
      }
      navigate(getRedirectTarget(result.profile.role, location.state?.from), {
        replace: true,
      })
    } catch (error) {
      if (error?.code === 'EMAIL_NOT_CONFIRMED') {
        setNeedsVerification(true)
      }
      setFormError(error?.message || 'Unable to sign in right now.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleResendVerification = async () => {
    setResendNotice('')
    setIsSubmitting(true)
    try {
      await resendVerificationEmail(values.email)
      setResendNotice(
        'A verification link has been sent to your email address.'
      )
    } catch (error) {
      setFormError(error?.message || 'Unable to resend verification email.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleForgotSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    setResetNotice('')

    const emailError = validateEmail(resetEmail)
    setResetError(emailError)
    if (emailError) {
      return
    }

    setIsSubmitting(true)
    try {
      await requestPasswordReset(resetEmail)
      setResetNotice(
        'If an account exists for this email address, a password reset link has been sent.'
      )
    } catch (error) {
      setFormError(error?.message || 'Unable to send password reset email.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthCardLayout
      eyebrow={copy.eyebrow}
      title={copy.title}
      subtitle={copy.subtitle}
    >
      {mode === 'login' ? (
        <>
          <div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B]">
              {copy.heading}
            </h2>
            <p className="mt-1 text-sm text-[#777777]">{copy.subheading}</p>
          </div>

          {showSessionExpired && (
            <ErrorMessage
              className="mt-5"
              message="Your session has expired. Please sign in again."
            />
          )}

          {showPasswordUpdated && (
            <p
              role="status"
              className="mt-5 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-medium text-emerald-900"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Your password has been updated. Please sign in with your new
                password.
              </span>
            </p>
          )}

          <ErrorMessage message={formError} className="mt-5" />

          {needsVerification && values.email.trim() && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#D4AF37]/40 bg-[#FAF8F2] p-3.5 text-xs text-[#242424]">
              <span>Need a new confirmation link?</span>
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={isSubmitting}
                className="font-semibold text-[#11121B] underline decoration-[#D4AF37] underline-offset-2"
              >
                Resend verification email
              </button>
            </div>
          )}

          {resendNotice && (
            <p
              role="status"
              className="mt-3 rounded-2xl border border-[#D4AF37]/40 bg-[#FAF8F2] p-3.5 text-xs text-[#242424]"
            >
              {resendNotice}
            </p>
          )}

          <form
            onSubmit={handleLoginSubmit}
            noValidate
            className="mt-6 space-y-5"
          >
            <FormInput
              id="login-email"
              name="email"
              label="Email address"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={values.email}
              onChange={handleChange}
              onBlur={handleBlur}
              error={errors.email}
              disabled={isSubmitting}
            />

            <FormInput
              id="login-password"
              name="password"
              label="Password"
              type="password"
              autoComplete="current-password"
              placeholder="Enter your password"
              value={values.password}
              onChange={handleChange}
              onBlur={handleBlur}
              error={errors.password}
              disabled={isSubmitting}
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#777777]">
                Session stays active in this browser tab.
              </span>

              <button
                type="button"
                onClick={() => {
                  setFormError('')
                  setResetError('')
                  setResetNotice('')
                  setResetEmail(values.email)
                  setMode('forgot')
                }}
                disabled={isSubmitting}
                className="text-sm font-medium text-[#11121B] underline decoration-[#D4AF37] underline-offset-4 hover:text-[#242424] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-6 py-3.5 text-sm font-semibold text-[#D4AF37] transition-colors hover:bg-[#1d1f2e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting && <LoadingSpinner size="sm" />}
              <span>{isSubmitting ? 'Signing In...' : 'Login'}</span>
            </button>
          </form>

          {portalRole === 'customer' && (
            <p className="mt-6 border-t border-[#11121B]/10 pt-5 text-center text-sm text-[#777777]">
              New to {BRAND_CONFIG.loyaltyProgramName}?{' '}
              <Link
                to="/join"
                className="font-semibold text-[#11121B] underline decoration-[#D4AF37] underline-offset-4 hover:text-[#242424]"
              >
                Join Now
              </Link>
            </p>
          )}
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={() => {
              setFormError('')
              setResetError('')
              setResetNotice('')
              setMode('login')
            }}
            disabled={isSubmitting}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#777777] hover:text-[#11121B] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Back to Login
          </button>

          <div className="mt-4">
            <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B]">
              Reset your password
            </h2>
            <p className="mt-1 text-sm text-[#777777]">
              Enter your registered email address and we will send a secure
              password recovery link.
            </p>
          </div>

          <ErrorMessage message={formError} className="mt-5" />

          {resetNotice && (
            <p
              role="status"
              className="mt-5 rounded-2xl border border-[#D4AF37]/40 bg-[#FAF8F2] p-3.5 text-xs leading-relaxed text-[#242424]"
            >
              {resetNotice}
            </p>
          )}

          <form
            onSubmit={handleForgotSubmit}
            noValidate
            className="mt-6 space-y-5"
          >
            <FormInput
              id="reset-email"
              name="resetEmail"
              label="Email address"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={resetEmail}
              onChange={(e) => {
                setResetEmail(e.target.value)
                setFormError('')
                setResetNotice('')
                if (resetError) {
                  setResetError(validateEmail(e.target.value))
                }
              }}
              onBlur={() => setResetError(validateEmail(resetEmail))}
              error={resetError}
              disabled={isSubmitting}
            />

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-6 py-3.5 text-sm font-semibold text-[#D4AF37] transition-colors hover:bg-[#1d1f2e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting && <LoadingSpinner size="sm" />}
              <span>
                {isSubmitting ? 'Sending Request...' : 'Send Reset Link'}
              </span>
            </button>
          </form>
        </>
      )}
    </AuthCardLayout>
  )
}
