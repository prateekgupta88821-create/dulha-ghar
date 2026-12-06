import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Check } from 'lucide-react'
import { BRAND_CONFIG } from '../config/brand'
import AuthCardLayout from '../components/auth/AuthCardLayout'
import ErrorMessage from '../components/common/ErrorMessage'
import FormInput from '../components/common/FormInput'
import LoadingSpinner from '../components/common/LoadingSpinner'
import { useAuth } from '../hooks/useAuth'
import {
  completeAuthCallback,
  updateAccountPassword,
} from '../services/authService'
import {
  getPasswordChecks,
  validateConfirmPassword,
  validatePasswordComplexity,
} from '../utils/validation'

export default function ResetPasswordPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { session, isRecoveryMode, signOut } = useAuth()

  const [checkingLink, setCheckingLink] = useState(true)
  const [linkError, setLinkError] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    let active = true

    const prepareRecoverySession = async () => {
      const urlError =
        searchParams.get('error_description') || searchParams.get('error')
      if (urlError) {
        if (active) {
          setLinkError(
            'This password reset link is invalid or has expired. Please request a new reset email.'
          )
          setCheckingLink(false)
        }
        return
      }

      const code = searchParams.get('code')
      const tokenHash = searchParams.get('token_hash')
      const type = searchParams.get('type')

      try {
        const result = await completeAuthCallback({ code, tokenHash, type })
        if (!active) return

        const activeSession = result?.session ?? session
        if (!activeSession && !isRecoveryMode) {
          setLinkError(
            'No active password recovery session found. Please request a fresh password reset link.'
          )
        }
      } catch (err) {
        if (active) {
          setLinkError(
            err?.message ||
              'This password reset link is invalid or has expired. Please request a new reset email.'
          )
        }
      } finally {
        if (active) {
          setCheckingLink(false)
        }
      }
    }

    prepareRecoverySession()
    return () => {
      active = false
    }
  }, [isRecoveryMode, searchParams, session])

  const handleSubmit = async (event) => {
    event.preventDefault()
    setSubmitError('')

    const pwdErr = validatePasswordComplexity(password)
    const confirmErr = validateConfirmPassword(password, confirmPassword)
    setErrors({ password: pwdErr, confirmPassword: confirmErr })
    if (pwdErr || confirmErr) return

    setIsSubmitting(true)
    try {
      await updateAccountPassword(password)
      await signOut()
      navigate('/login', {
        replace: true,
        state: { passwordUpdated: true },
      })
    } catch (err) {
      setSubmitError(err?.message || 'Unable to update your password.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const passwordChecks = getPasswordChecks(password)

  return (
    <AuthCardLayout
      eyebrow="Password Recovery"
      title={`Reset ${BRAND_CONFIG.shopName} Password`}
      subtitle={`Set a new password for your ${BRAND_CONFIG.loyaltyProgramName} account.`}
    >
      {checkingLink ? (
        <div className="py-10 text-center">
          <LoadingSpinner
            size="lg"
            label="Validating recovery link..."
            centered
          />
        </div>
      ) : linkError ? (
        <div className="space-y-5">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#11121B]">
              Recovery link expired
            </h2>
            <p className="mt-1 text-sm text-[#777777]">
              For your security, password recovery links can only be used once
              within their validity window.
            </p>
          </div>
          <ErrorMessage message={linkError} />
          <Link
            to="/login"
            className="inline-flex rounded-full border border-[#D4AF37] bg-[#11121B] px-6 py-3 text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
          >
            Return to Login &amp; Request New Link
          </Link>
        </div>
      ) : (
        <>
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#11121B]">
              Choose a new password
            </h2>
            <p className="mt-1 text-sm text-[#777777]">
              Your new password must meet all complexity requirements below.
            </p>
          </div>

          <ErrorMessage message={submitError} className="mt-5" />

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
            <div>
              <FormInput
                id="reset-new-password"
                name="password"
                label="New password"
                type="password"
                autoComplete="new-password"
                placeholder="Enter a strong password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setSubmitError('')
                  if (errors.password) {
                    setErrors((prev) => ({
                      ...prev,
                      password: validatePasswordComplexity(e.target.value),
                    }))
                  }
                }}
                error={errors.password}
                disabled={isSubmitting}
                describedByExtra="reset-password-requirements"
              />

              <ul
                id="reset-password-requirements"
                className="mt-3 grid grid-cols-1 gap-1.5 rounded-2xl bg-[#FAF8F2] p-3.5 text-xs sm:grid-cols-2"
                aria-label="Password requirements"
              >
                {passwordChecks.map((check) => (
                  <li
                    key={check.id}
                    className={`flex items-center gap-2 ${
                      check.passed
                        ? 'font-medium text-emerald-700'
                        : 'text-[#777777]'
                    }`}
                  >
                    <Check
                      className={`h-3.5 w-3.5 shrink-0 ${
                        check.passed ? 'text-emerald-600' : 'text-stone-400'
                      }`}
                      aria-hidden="true"
                    />
                    <span>{check.label}</span>
                  </li>
                ))}
              </ul>
            </div>

            <FormInput
              id="reset-confirm-password"
              name="confirmPassword"
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              placeholder="Re-enter your new password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value)
                setSubmitError('')
                if (errors.confirmPassword) {
                  setErrors((prev) => ({
                    ...prev,
                    confirmPassword: validateConfirmPassword(
                      password,
                      e.target.value
                    ),
                  }))
                }
              }}
              error={errors.confirmPassword}
              disabled={isSubmitting}
            />

            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-6 py-3.5 text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting && <LoadingSpinner size="sm" />}
              <span>
                {isSubmitting ? 'Updating Password...' : 'Update Password'}
              </span>
            </button>
          </form>
        </>
      )}
    </AuthCardLayout>
  )
}
