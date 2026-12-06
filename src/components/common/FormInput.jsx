import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export default function FormInput({
  id,
  name,
  label,
  as = 'input',
  type = 'text',
  autoComplete,
  placeholder,
  value,
  onChange,
  onBlur,
  error,
  hint,
  disabled = false,
  describedByExtra,
  children,
  className = '',
  ...rest
}) {
  const [showPassword, setShowPassword] = useState(false)
  const isPassword = as === 'input' && type === 'password'
  const resolvedType = isPassword && showPassword ? 'text' : type

  const errorId = `${id}-error`
  const hintId = `${id}-hint`
  const describedBy = [
    describedByExtra,
    hint && !error ? hintId : null,
    error ? errorId : null,
  ]
    .filter(Boolean)
    .join(' ')

  const baseControlClasses = `w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-[#242424] placeholder:text-[#777777]/70 focus:outline-none disabled:cursor-not-allowed disabled:bg-[#FAF8F2] ${
    error
      ? 'border-red-500 focus:border-red-600'
      : 'border-[#11121B]/20 focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]'
  } ${isPassword ? 'pr-11' : ''} ${className}`

  return (
    <div>
      {label && (
        <label
          htmlFor={id}
          className="block text-sm font-medium text-[#242424]"
        >
          {label}
        </label>
      )}

      <div className={label ? 'relative mt-1.5' : 'relative'}>
        {as === 'select' ? (
          <select
            id={id}
            name={name}
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            disabled={disabled}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy || undefined}
            className={baseControlClasses}
            {...rest}
          >
            {children}
          </select>
        ) : as === 'textarea' ? (
          <textarea
            id={id}
            name={name}
            placeholder={placeholder}
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            disabled={disabled}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy || undefined}
            className={baseControlClasses}
            {...rest}
          />
        ) : (
          <input
            id={id}
            name={name}
            type={resolvedType}
            autoComplete={autoComplete}
            placeholder={placeholder}
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            disabled={disabled}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy || undefined}
            className={baseControlClasses}
            {...rest}
          />
        )}

        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            disabled={disabled}
            aria-label={
              showPassword
                ? `Hide ${(label || 'password').toLowerCase()}`
                : `Show ${(label || 'password').toLowerCase()}`
            }
            aria-pressed={showPassword}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-[#777777] hover:text-[#11121B] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] disabled:opacity-50"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {hint && !error && (
        <p id={hintId} className="mt-1.5 text-xs text-[#777777]">
          {hint}
        </p>
      )}

      {error && (
        <p id={errorId} role="alert" className="mt-1.5 text-xs text-red-700">
          {error}
        </p>
      )}
    </div>
  )
}
