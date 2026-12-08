export const ALLOWED_MILESTONE_STAMPS = [3, 6, 9]

export const TIER_BY_MILESTONE = {
  3: 'GIFT',
  6: 'SUPER GIFT',
  9: 'PREMIUM GIFT',
}

export const GIFT_IMAGE_ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
]

export const GIFT_IMAGE_ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp']
export const GIFT_IMAGE_MAX_BYTES = 2 * 1024 * 1024 // 2 MB

/**
 * Validate an uploaded gift image file's MIME type, extension, and size (max 2 MB).
 * @param {File | { name?: string, type?: string, size?: number }} file
 * @returns {{ valid: boolean, error: string }}
 */
export function validateGiftImageFile(file) {
  if (!file) {
    return { valid: false, error: 'Please select an image file to upload.' }
  }

  const mime = String(file.type ?? '').toLowerCase()
  const name = String(file.name ?? '').toLowerCase()
  const ext = name.includes('.') ? name.split('.').pop() : ''

  if (
    !GIFT_IMAGE_ALLOWED_MIME_TYPES.includes(mime) ||
    !GIFT_IMAGE_ALLOWED_EXTENSIONS.includes(ext)
  ) {
    return {
      valid: false,
      error: 'Unsupported image format. Upload a JPG, PNG, or WebP image.',
    }
  }

  const size = Number(file.size ?? 0)
  if (!Number.isFinite(size) || size <= 0) {
    return { valid: false, error: 'Selected image file is empty.' }
  }

  if (size > GIFT_IMAGE_MAX_BYTES) {
    return {
      valid: false,
      error: 'Image file size exceeds the 2 MB maximum limit.',
    }
  }

  return { valid: true, error: '' }
}

/**
 * Parse and validate non-negative whole number inventory values.
 */
export function parseNonNegativeInventory(rawValue) {
  const normalized = String(rawValue ?? '').trim()
  if (!/^\d+$/.test(normalized)) {
    return { valid: false, value: NaN }
  }
  const num = Number(normalized)
  if (!Number.isSafeInteger(num) || num < 0) {
    return { valid: false, value: NaN }
  }
  return { valid: true, value: num }
}

/**
 * Compute consistent display availability status for a showroom gift.
 */
export function getGiftAvailability({ isActive, stockQuantity }) {
  const qty = Number(stockQuantity ?? 0)
  if (!isActive) {
    return 'Inactive'
  }
  if (qty <= 0) {
    return 'Out of Stock'
  }
  if (qty <= 5) {
    return 'Low Stock'
  }
  return 'In Stock'
}

/**
 * Validate complete Gift Management create/edit inputs.
 */
export function validateGiftForm({
  title,
  description,
  milestoneStamps,
  voucherPrefix,
  stockQuantity,
  isActive = true,
  editingGiftId = null,
  existingGifts = [],
}) {
  const errors = {}

  const trimmedTitle = String(title ?? '').trim()
  if (!trimmedTitle || trimmedTitle.length < 2) {
    errors.title = 'Gift name must be at least 2 characters.'
  } else if (trimmedTitle.length > 120) {
    errors.title = 'Gift name must be 120 characters or fewer.'
  }

  const trimmedDescription = String(description ?? '').trim()
  if (!trimmedDescription || trimmedDescription.length < 2) {
    errors.description = 'Gift description must be at least 2 characters.'
  } else if (trimmedDescription.length > 500) {
    errors.description = 'Gift description must be 500 characters or fewer.'
  }

  const milestone = Number(milestoneStamps)
  if (!ALLOWED_MILESTONE_STAMPS.includes(milestone)) {
    errors.milestoneStamps = 'Milestone must be 3, 6, or 9 stamps.'
  }

  const normalizedPrefix = String(voucherPrefix ?? '')
    .trim()
    .toUpperCase()
  if (!normalizedPrefix || normalizedPrefix.length < 2) {
    errors.voucherPrefix = 'Voucher prefix must be at least 2 characters.'
  } else if (!/^[A-Z0-9-]+$/.test(normalizedPrefix)) {
    errors.voucherPrefix =
      'Voucher prefix may only contain uppercase letters, numbers, and hyphens.'
  }

  const parsedStock = parseNonNegativeInventory(stockQuantity)
  if (!parsedStock.valid) {
    errors.stockQuantity =
      'Available quantity must be a whole number (0 or greater).'
  }

  if (
    !errors.milestoneStamps &&
    Boolean(isActive) &&
    Array.isArray(existingGifts)
  ) {
    const conflict = existingGifts.find(
      (gift) =>
        gift.id !== editingGiftId &&
        Boolean(gift.isActive) &&
        Number(gift.milestoneStamps) === milestone
    )
    if (conflict) {
      errors.milestoneStamps = `An active gift ("${conflict.title}") is already set for the ${milestone}-stamp milestone. Deactivate it or mark this gift inactive first.`
    }
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      title: trimmedTitle,
      description: trimmedDescription,
      milestoneStamps: milestone,
      tierCode: TIER_BY_MILESTONE[milestone] ?? 'GIFT',
      voucherPrefix: normalizedPrefix,
      stockQuantity: parsedStock.valid ? parsedStock.value : 0,
      isActive: Boolean(isActive),
    },
  }
}
