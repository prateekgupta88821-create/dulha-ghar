import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { CheckCircle2, Mail } from 'lucide-react'
import { BRAND_CONFIG } from '../config/brand'
import AuthCardLayout from '../components/auth/AuthCardLayout'
import ErrorMessage from '../components/common/ErrorMessage'
import FormInput from '../components/common/FormInput'
import LoadingSpinner from '../components/common/LoadingSpinner'
import { useAuth } from '../hooks/useAuth'
import {
  completeAuthCallback,
  resendVerificationEmail,
} from '../services/authService'
import { validateEmail } from '../utils/validation'

export default function AuthCallbackPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { refreshProfile } = useAuth()

  const [status, setStatus] = useState('verifying') // 'verifying' | 'success' | 'error'
  const [errorMessage, setErrorMessage] = useState('')
  const [resendEmail, setResendEmail] = useState('')
  const [resendError, setResendError] = useState('')
  const [resendSuccess, setResendSuccess] = useState('')
  const [isResending, setIsResending] = useState(false)

  useEffect(() => {
    let active = true

    const verify = async () => {
      const urlError =
        searchParams.get('error_description') || searchParams.get('error')
      if (urlError) {
        if (active) {
          setStatus('error')
          setErrorMessage(
            'Email verification failed or the link has expired. You can request a new verification link below.'
          )
        }
        return
      }

      const code = searchParams.get('code')
      const tokenHash = searchParams.get('token_hash')
      const type = searchParams.get('type')

      try {
        const result = await completeAuthCallback({ code, tokenHash, type })
        if (!active) return

        if (type === 'recovery') {
          navigate('/reset-password', { replace: true })
          return
        }

        if (result?.session?.user || result?.user) {
          await refreshProfile()
          if (active) {
            setStatus('success')
          }
        } else {
          setStatus('error')
          setErrorMessage(
            'No active verification token was found. Please request a fresh verification email.'
          )
        }
      } catch (err) {
        if (active) {
          setStatus('error')
          setErrorMessage(
            err?.message ||
              'Email verification failed or expired. Please request a new link.'
          )
        }
      }
    }

    verify()
    return () => {
      active = false
    }
  }, [navigate, refreshProfile, searchParams])

  const handleResend = async (event) => {
    event.preventDefault()
    setResendSuccess('')

    const emailErr = validateEmail(resendEmail)
    setResendError(emailErr)
    if (emailErr) return

    setIsResending(true)
    try {
      await resendVerificationEmail(resendEmail)
      setResendSuccess(
        'If an unverified account exists for this email, a new verification link has been sent.'
      )
    } catch (err) {
      setResendError(err?.message || 'Unable to resend verification email.')
    } finally {
      setIsResending(false)
    }
  }

  return (
    <AuthCardLayout
      eyebrow="Email Verification"
      title={BRAND_CONFIG.loyaltyProgramName}
      subtitle={`Confirming your ${BRAND_CONFIG.shopName} email address for your ${BRAND_CONFIG.loyaltyCardName}.`}
    >
      {status === 'verifying' && (
        <div className="py-10 text-center">
          <LoadingSpinner
            size="lg"
            label="Verifying your email link..."
            centered
          />
        </div>
      )}

      {status === 'success' && (
        <div className="space-y-5 py-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#11121B] text-[#D4AF37]">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#11121B]">
              Email verified successfully
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[#777777]">
              Your {BRAND_CONFIG.loyaltyProgramName} account is now active. You
              can access your {BRAND_CONFIG.loyaltyCardName} right away.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/dashboard', { replace: true })}
              className="rounded-full border border-[#D4AF37] bg-[#11121B] px-6 py-3 text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
            >
              Go to My Dashboard
            </button>
            <Link
              to="/login"
              className="rounded-full border border-[#11121B]/20 px-6 py-3 text-sm font-medium text-[#242424] hover:bg-[#FAF8F2]"
            >
              Sign In
            </Link>
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="space-y-5">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#11121B]">
              Verification unsuccessful
            </h2>
            <p className="mt-1 text-sm text-[#777777]">
              Request a fresh confirmation email below to complete signup.
            </p>
          </div>

          <ErrorMessage message={errorMessage} />

          <form onSubmit={handleResend} noValidate className="space-y-4">
            <FormInput
              id="callback-resend-email"
              name="resendEmail"
              label="Registered email address"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              value={resendEmail}
              onChange={(e) => {
                setResendEmail(e.target.value)
                setResendError('')
              }}
              error={resendError}
              disabled={isResending}
            />

            {resendSuccess && (
              <p
                role="status"
                className="flex items-start gap-2 rounded-2xl border border-[#D4AF37]/40 bg-[#FAF8F2] p-3.5 text-xs text-[#242424]"
              >
                <Mail
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF37]"
                  aria-hidden="true"
                />
                <span>{resendSuccess}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={isResending}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-6 py-3 text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e] disabled:opacity-60"
            >
              {isResending && <LoadingSpinner size="sm" />}
              <span>
                {isResending ? 'Sending...' : 'Resend Verification Email'}
              </span>
            </button>
          </form>
        </div>
      )}
    </AuthCardLayout>
  )
}
