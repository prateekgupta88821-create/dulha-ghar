export const MINIMUM_ELIGIBLE_BILL_INR = 1000
export const ALLOWED_PAYMENT_METHODS = ['cash', 'card', 'upi', 'other']

/**
 * Format an INR currency value cleanly for showroom displays.
 * @param {number|string} value
 * @returns {string}
 */
export function formatInr(value) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) {
    return '₹0.00'
  }
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(numeric)
}

/**
 * Parse and validate a non-negative monetary amount rounded to 2 decimal places.
 * @param {string|number} rawValue
 * @returns {{ valid: boolean, value: number }}
 */
export function parseNonNegativeMoney(rawValue) {
  if (rawValue === '' || rawValue === null || rawValue === undefined) {
    return { valid: true, value: 0 }
  }
  const normalized = String(rawValue).trim()
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    return { valid: false, value: NaN }
  }
  const num = Number(normalized)
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false, value: NaN }
  }
  return { valid: true, value: Math.round(num * 100) / 100 }
}

/**
 * Calculate line subtotal, discount, and server-preview final amount.
 * Always derives line totals from unitPrice * quantity.
 * @param {{ items: Array<{ quantity: number|string, unitPrice: number|string }>, discountAmount?: number|string }} params
 */
export function calculateBillPreview({ items = [], discountAmount = 0 }) {
  let subtotal = 0
  let hasInvalidLine = false

  for (const item of items) {
    const qty = Number(item?.quantity)
    const parsedPrice = parseNonNegativeMoney(item?.unitPrice ?? 0)
    if (!Number.isInteger(qty) || qty <= 0 || !parsedPrice.valid) {
      hasInvalidLine = true
      continue
    }
    subtotal += Math.round(qty * parsedPrice.value * 100) / 100
  }

  subtotal = Math.round(subtotal * 100) / 100
  const parsedDiscount = parseNonNegativeMoney(discountAmount)
  const discount = parsedDiscount.valid ? parsedDiscount.value : NaN
  const finalAmount =
    Number.isFinite(discount) ? Math.round((subtotal - discount) * 100) / 100 : NaN

  return {
    subtotal,
    discount,
    finalAmount,
    hasInvalidLine,
    isDiscountValid: parsedDiscount.valid && discount <= subtotal,
    meetsMinimumBill:
      Number.isFinite(finalAmount) && finalAmount >= MINIMUM_ELIGIBLE_BILL_INR,
  }
}

/**
 * Validate complete counter purchase verification form inputs before calling the server RPC.
 * Note: The PostgreSQL RPC still recomputes authoritative totals from database product prices.
 */
export function validatePurchaseVerificationForm({
  customerId,
  customerIsActive = true,
  billNumber,
  billDate,
  paymentMethod,
  items,
  discountAmount,
}) {
  const errors = {}

  if (!customerId || !String(customerId).trim()) {
    errors.customerId = 'Select an active Gift Club customer.'
  } else if (!customerIsActive) {
    errors.customerId = 'Selected customer account is inactive and cannot earn stamps.'
  }

  const trimmedBill = String(billNumber ?? '').trim()
  if (!trimmedBill || trimmedBill.length < 2) {
    errors.billNumber = 'Enter a valid showroom bill number (minimum 2 characters).'
  } else if (trimmedBill.length > 64) {
    errors.billNumber = 'Bill number must be 64 characters or fewer.'
  }

  if (!billDate || Number.isNaN(new Date(billDate).getTime())) {
    errors.billDate = 'Select a valid bill date.'
  } else {
    const parsedDate = new Date(billDate)
    const maxAllowed = new Date(Date.now() + 24 * 60 * 60 * 1000)
    if (parsedDate > maxAllowed) {
      errors.billDate = 'Bill date cannot be in the future.'
    }
  }

  if (!ALLOWED_PAYMENT_METHODS.includes(String(paymentMethod ?? '').toLowerCase())) {
    errors.paymentMethod = 'Select a valid payment method.'
  }

  if (!Array.isArray(items) || items.length === 0) {
    errors.items = 'Add at least one showroom product.'
  } else {
    const lineErrorIndex = items.findIndex((line) => {
      if (!line?.productId) return true
      const qty = Number(line.quantity)
      if (!Number.isInteger(qty) || qty <= 0) return true
      const priceCheck = parseNonNegativeMoney(line.unitPrice)
      return !priceCheck.valid
    })

    if (lineErrorIndex !== -1) {
      const badLine = items[lineErrorIndex]
      if (!badLine?.productId) {
        errors.items = `Line ${lineErrorIndex + 1}: select an active showroom product.`
      } else if (!Number.isInteger(Number(badLine.quantity)) || Number(badLine.quantity) <= 0) {
        errors.items = `Line ${lineErrorIndex + 1}: quantity must be a positive whole number.`
      } else {
        errors.items = `Line ${lineErrorIndex + 1}: unit price must be a non-negative monetary value.`
      }
    }
  }

  const preview = calculateBillPreview({ items, discountAmount })

  if (Number.isNaN(preview.discount)) {
    errors.discountAmount = 'Discount must be a valid non-negative amount.'
  } else if (preview.discount > preview.subtotal) {
    errors.discountAmount = 'Discount cannot exceed the items subtotal.'
  }

  if (
    !errors.items &&
    !errors.discountAmount &&
    (!Number.isFinite(preview.finalAmount) || preview.finalAmount < MINIMUM_ELIGIBLE_BILL_INR)
  ) {
    errors.finalAmount = `Final eligible bill amount must be at least ${formatInr(MINIMUM_ELIGIBLE_BILL_INR)} to earn a stamp.`
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    preview,
  }
}
