const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * Validate a customer's full name.
 * @param {string} value
 * @returns {string} Error message or empty string when valid.
 */
export function validateFullName(value) {
  const trimmed = value.trim()
  if (!trimmed) {
    return 'Full name is required.'
  }
  if (trimmed.length < 2) {
    return 'Full name must be at least 2 characters.'
  }
  if (trimmed.length > 80) {
    return 'Full name must be 80 characters or fewer.'
  }
  return ''
}

/**
 * Validate an email address format.
 * @param {string} value
 * @returns {string} Error message or empty string when valid.
 */
export function validateEmail(value) {
  const trimmed = value.trim()
  if (!trimmed) {
    return 'Email address is required.'
  }
  if (!EMAIL_REGEX.test(trimmed)) {
    return 'Enter a valid email address (for example, name@example.com).'
  }
  return ''
}

/**
 * Validate a mobile phone number (10 to 15 digits, optional leading + and separators).
 * @param {string} value
 * @returns {string} Error message or empty string when valid.
 */
export function validateMobileNumber(value) {
  const trimmed = value.trim()
  if (!trimmed) {
    return 'Mobile number is required.'
  }
  if (!/^\+?[\d\s()-]+$/.test(trimmed)) {
    return 'Mobile number can only contain digits, spaces, parentheses, hyphens, or a leading +.'
  }
  const digitsOnly = trimmed.replace(/\D/g, '')
  if (digitsOnly.length < 10 || digitsOnly.length > 15) {
    return 'Enter a valid mobile number with 10 to 15 digits.'
  }
  return ''
}

/**
 * Return individual complexity checks for password strength guidance.
 * @param {string} value
 */
export function getPasswordChecks(value) {
  return [
    {
      id: 'length',
      label: 'At least 8 characters',
      passed: value.length >= 8,
    },
    {
      id: 'uppercase',
      label: 'One uppercase letter (A-Z)',
      passed: /[A-Z]/.test(value),
    },
    {
      id: 'lowercase',
      label: 'One lowercase letter (a-z)',
      passed: /[a-z]/.test(value),
    },
    {
      id: 'number',
      label: 'One number (0-9)',
      passed: /\d/.test(value),
    },
  ]
}

/**
 * Validate password presence and complexity for registration.
 * @param {string} value
 * @returns {string} Error message or empty string when valid.
 */
export function validatePasswordComplexity(value) {
  if (!value) {
    return 'Password is required.'
  }
  const failed = getPasswordChecks(value).filter((check) => !check.passed)
  if (failed.length > 0) {
    return `Password must include: ${failed.map((c) => c.label.toLowerCase()).join(', ')}.`
  }
  return ''
}

/**
 * Validate password presence for login (without exposing registration rules).
 * @param {string} value
 * @returns {string} Error message or empty string when valid.
 */
export function validateLoginPassword(value) {
  if (!value) {
    return 'Password is required.'
  }
  return ''
}

/**
 * Validate that confirmation password matches the primary password.
 * @param {string} password
 * @param {string} confirmPassword
 * @returns {string} Error message or empty string when valid.
 */
export function validateConfirmPassword(password, confirmPassword) {
  if (!confirmPassword) {
    return 'Please confirm your password.'
  }
  if (password !== confirmPassword) {
    return 'Passwords do not match.'
  }
  return ''
}
