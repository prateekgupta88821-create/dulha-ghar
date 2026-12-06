import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { BRAND_CONFIG } from '../config/brand'
import AuthCardLayout from '../components/auth/AuthCardLayout'
import ErrorMessage from '../components/common/ErrorMessage'
import FormInput from '../components/common/FormInput'
import LoadingSpinner from '../components/common/LoadingSpinner'
import { loginCustomer, requestPasswordReset } from '../services/authService'
import { validateEmail, validateLoginPassword } from '../utils/validation'

const PORTAL_COPY = {
  customer: {
    eyebrow: 'Member Access',
    title: `Welcome Back to ${BRAND_CONFIG.shopName}`,
    subtitle: `Sign in to view your ${BRAND_CONFIG.loyaltyCardName}, check stamp milestones, and explore showroom gifts.`,
    heading: 'Sign in to your Gift Club account',
    subheading: `Use the email and password registered with ${BRAND_CONFIG.loyaltyProgramName}.`,
  },
  staff: {
    eyebrow: 'Showroom Staff Access',
    title: `${BRAND_CONFIG.shopName} Staff Desk`,
    subtitle: `Sign in with your showroom staff credentials to verify purchases and issue ${BRAND_CONFIG.loyaltyCardName} stamps.`,
    heading: 'Staff portal sign in',
    subheading: 'Authorized showroom counter associates only.',
  },
  admin: {
    eyebrow: 'Showroom Admin Access',
    title: `${BRAND_CONFIG.shopName} Admin`,
    subtitle: `Sign in with your administrator credentials to manage ${BRAND_CONFIG.loyaltyProgramName} rewards, members, and reports.`,
    heading: 'Administrator sign in',
    subheading: 'Authorized showroom management only.',
  },
}

export default function LoginPage({ portalRole = 'customer' }) {
  const copy = PORTAL_COPY[portalRole] ?? PORTAL_COPY.customer

  const [mode, setMode] = useState('login')
  const [values, setValues] = useState({
    email: '',
    password: '',
    rememberMe: false,
  })
  const [resetEmail, setResetEmail] = useState('')
  const [touched, setTouched] = useState({})
  const [errors, setErrors] = useState({})
  const [resetError, setResetError] = useState('')
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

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
    const { name, type, value, checked } = event.target
    const nextValue = type === 'checkbox' ? checked : value
    const nextValues = { ...values, [name]: nextValue }
    setValues(nextValues)
    setFormError('')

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
      await loginCustomer({
        email: values.email.trim(),
        password: values.password,
        rememberMe: values.rememberMe,
        role: portalRole,
      })
    } catch (error) {
      setFormError(error?.message || 'Unable to sign in right now.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleForgotSubmit = async (event) => {
    event.preventDefault()
    setFormError('')

    const emailError = validateEmail(resetEmail)
    setResetError(emailError)
    if (emailError) {
      return
    }

    setIsSubmitting(true)
    try {
      await requestPasswordReset(resetEmail.trim())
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

          <ErrorMessage message={formError} className="mt-5" />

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
              <label
                htmlFor="login-remember"
                className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#242424]"
              >
                <input
                  id="login-remember"
                  name="rememberMe"
                  type="checkbox"
                  checked={values.rememberMe}
                  onChange={handleChange}
                  disabled={isSubmitting}
                  className="h-4 w-4 rounded border-[#11121B]/30 text-[#11121B] focus:ring-[#D4AF37]"
                />
                <span>Remember me</span>
              </label>

              <button
                type="button"
                onClick={() => {
                  setFormError('')
                  setResetError('')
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
              Enter your registered email address and we will prepare a recovery
              link once authentication is connected.
            </p>
          </div>

          <ErrorMessage message={formError} className="mt-5" />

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
