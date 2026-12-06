import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check } from 'lucide-react'
import { BRAND_CONFIG } from '../config/brand'
import AuthCardLayout from '../components/auth/AuthCardLayout'
import ErrorMessage from '../components/common/ErrorMessage'
import FormInput from '../components/common/FormInput'
import LoadingSpinner from '../components/common/LoadingSpinner'
import { registerCustomer } from '../services/authService'
import {
  getPasswordChecks,
  validateConfirmPassword,
  validateEmail,
  validateFullName,
  validateMobileNumber,
  validatePasswordComplexity,
} from '../utils/validation'

const INITIAL_VALUES = {
  fullName: '',
  email: '',
  mobileNumber: '',
  password: '',
  confirmPassword: '',
  acceptedTerms: false,
}

export default function JoinPage() {
  const [values, setValues] = useState(INITIAL_VALUES)
  const [touched, setTouched] = useState({})
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const validateField = (fieldName, nextValues) => {
    switch (fieldName) {
      case 'fullName':
        return validateFullName(nextValues.fullName)
      case 'email':
        return validateEmail(nextValues.email)
      case 'mobileNumber':
        return validateMobileNumber(nextValues.mobileNumber)
      case 'password':
        return validatePasswordComplexity(nextValues.password)
      case 'confirmPassword':
        return validateConfirmPassword(
          nextValues.password,
          nextValues.confirmPassword
        )
      case 'acceptedTerms':
        return nextValues.acceptedTerms
          ? ''
          : 'You must accept the terms and conditions to join.'
      default:
        return ''
    }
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

    if (name === 'password' && touched.confirmPassword) {
      setErrors((prev) => ({
        ...prev,
        confirmPassword: validateField('confirmPassword', nextValues),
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

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError('')

    setTouched({
      fullName: true,
      email: true,
      mobileNumber: true,
      password: true,
      confirmPassword: true,
      acceptedTerms: true,
    })

    const validationErrors = {
      fullName: validateField('fullName', values),
      email: validateField('email', values),
      mobileNumber: validateField('mobileNumber', values),
      password: validateField('password', values),
      confirmPassword: validateField('confirmPassword', values),
      acceptedTerms: validateField('acceptedTerms', values),
    }
    setErrors(validationErrors)

    if (Object.values(validationErrors).some(Boolean)) {
      return
    }

    setIsSubmitting(true)
    try {
      await registerCustomer({
        fullName: values.fullName.trim(),
        email: values.email.trim(),
        mobileNumber: values.mobileNumber.trim(),
        password: values.password,
      })
    } catch (error) {
      setFormError(
        error?.message || 'Unable to complete registration right now.'
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const passwordChecks = getPasswordChecks(values.password)

  return (
    <AuthCardLayout
      eyebrow="Customer Registration"
      title={`Join ${BRAND_CONFIG.loyaltyProgramName}`}
      subtitle={`Create your complimentary ${BRAND_CONFIG.loyaltyCardName} to start collecting stamps at ${BRAND_CONFIG.shopName}.`}
    >
      <div>
        <h2 className="font-display text-2xl font-semibold tracking-tight text-[#11121B]">
          Create your Gift Club account
        </h2>
        <p className="mt-1 text-sm text-[#777777]">
          Enter your details below. All fields are required.
        </p>
      </div>

      <ErrorMessage message={formError} className="mt-5" />

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
        <FormInput
          id="register-full-name"
          name="fullName"
          label="Full name"
          type="text"
          autoComplete="name"
          placeholder="Aarav Mehta"
          value={values.fullName}
          onChange={handleChange}
          onBlur={handleBlur}
          error={errors.fullName}
          disabled={isSubmitting}
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <FormInput
            id="register-email"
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
            id="register-mobile"
            name="mobileNumber"
            label="Mobile number"
            type="tel"
            autoComplete="tel"
            placeholder="+91 98765 43210"
            value={values.mobileNumber}
            onChange={handleChange}
            onBlur={handleBlur}
            error={errors.mobileNumber}
            disabled={isSubmitting}
            hint="Used at showroom billing to locate your Gift Club Passport."
          />
        </div>

        <div>
          <FormInput
            id="register-password"
            name="password"
            label="Password"
            type="password"
            autoComplete="new-password"
            placeholder="Create a strong password"
            value={values.password}
            onChange={handleChange}
            onBlur={handleBlur}
            error={errors.password}
            disabled={isSubmitting}
            describedByExtra="password-requirements"
          />

          <ul
            id="password-requirements"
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
          id="register-confirm-password"
          name="confirmPassword"
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          value={values.confirmPassword}
          onChange={handleChange}
          onBlur={handleBlur}
          error={errors.confirmPassword}
          disabled={isSubmitting}
        />

        <div>
          <div className="flex items-start gap-2.5">
            <input
              id="register-terms"
              name="acceptedTerms"
              type="checkbox"
              checked={values.acceptedTerms}
              onChange={handleChange}
              onBlur={handleBlur}
              disabled={isSubmitting}
              aria-invalid={Boolean(errors.acceptedTerms)}
              aria-describedby={
                errors.acceptedTerms ? 'register-terms-error' : undefined
              }
              className="mt-1 h-4 w-4 rounded border-[#11121B]/30 text-[#11121B] focus:ring-[#D4AF37]"
            />
            <label
              htmlFor="register-terms"
              className="text-xs leading-relaxed text-[#777777]"
            >
              I have read and accept the{' '}
              <Link
                to="/#terms"
                className="font-medium text-[#11121B] underline decoration-[#D4AF37] underline-offset-2 hover:text-[#242424]"
              >
                {BRAND_CONFIG.loyaltyProgramName} Terms &amp; Conditions
              </Link>
              .
            </label>
          </div>
          {errors.acceptedTerms && (
            <p
              id="register-terms-error"
              role="alert"
              className="mt-1.5 text-xs text-red-700"
            >
              {errors.acceptedTerms}
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-6 py-3.5 text-sm font-semibold text-[#D4AF37] transition-colors hover:bg-[#1d1f2e] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting && <LoadingSpinner size="sm" />}
          <span>
            {isSubmitting
              ? 'Creating Account...'
              : `Join ${BRAND_CONFIG.loyaltyProgramName}`}
          </span>
        </button>
      </form>

      <p className="mt-6 border-t border-[#11121B]/10 pt-5 text-center text-sm text-[#777777]">
        Already a member?{' '}
        <Link
          to="/login"
          className="font-semibold text-[#11121B] underline decoration-[#D4AF37] underline-offset-4 hover:text-[#242424]"
        >
          Login here
        </Link>
      </p>
    </AuthCardLayout>
  )
}
