import {
  getGiftAvailability,
  parseNonNegativeInventory,
  validateGiftImageFile,
} from './giftValidation.js'
import { parseNonNegativeMoney } from './purchaseValidation.js'

export const PRODUCT_CATEGORIES = [
  'Menswear',
  'Groom Wear',
  'Womenswear',
  'Kids Wear',
  'Accessories',
]

export const validateProductImageFile = validateGiftImageFile
export const getProductAvailability = getGiftAvailability

/**
 * Validate complete showroom product create/edit form values before database mutation.
 */
export function validateProductForm({
  sku,
  name,
  category,
  description = '',
  price,
  originalPrice = '',
  stockQuantity,
  isActive = true,
  editingProductId = null,
  existingProducts = [],
}) {
  const errors = {}

  const normalizedSku = String(sku ?? '')
    .trim()
    .toUpperCase()
  if (!normalizedSku || normalizedSku.length < 2) {
    errors.sku = 'SKU must be at least 2 characters.'
  } else if (normalizedSku.length > 32) {
    errors.sku = 'SKU must be 32 characters or fewer.'
  } else if (!/^[A-Z0-9-]+$/.test(normalizedSku)) {
    errors.sku = 'SKU may only contain uppercase letters, numbers, and hyphens.'
  } else if (Array.isArray(existingProducts)) {
    const duplicate = existingProducts.find(
      (item) =>
        item.id !== editingProductId &&
        String(item.sku ?? '').trim().toUpperCase() === normalizedSku
    )
    if (duplicate) {
      errors.sku = `SKU "${normalizedSku}" is already assigned to "${duplicate.name}".`
    }
  }

  const trimmedName = String(name ?? '').trim()
  if (!trimmedName || trimmedName.length < 2) {
    errors.name = 'Product name must be at least 2 characters.'
  } else if (trimmedName.length > 140) {
    errors.name = 'Product name must be 140 characters or fewer.'
  }

  const trimmedCategory = String(category ?? '').trim()
  if (!trimmedCategory || trimmedCategory.length < 2) {
    errors.category = 'Select or enter a valid product category.'
  } else if (trimmedCategory.length > 60) {
    errors.category = 'Category must be 60 characters or fewer.'
  }

  const trimmedDescription = String(description ?? '').trim()
  if (trimmedDescription.length > 600) {
    errors.description = 'Product description must be 600 characters or fewer.'
  }

  const rawSellingPrice = String(price ?? '').trim()
  const parsedPrice = parseNonNegativeMoney(rawSellingPrice)
  if (!rawSellingPrice || !parsedPrice.valid) {
    errors.price = 'Enter a valid selling price (0 or greater, up to 2 decimals).'
  }

  const rawOriginalPrice = String(originalPrice ?? '').trim()
  let normalizedOriginalPrice = null
  if (rawOriginalPrice !== '') {
    const parsedOriginal = parseNonNegativeMoney(rawOriginalPrice)
    if (!parsedOriginal.valid) {
      errors.originalPrice =
        'Enter a valid original price (0 or greater, up to 2 decimals).'
    } else if (!errors.price && parsedOriginal.value < parsedPrice.value) {
      errors.originalPrice =
        'Original price must be greater than or equal to selling price.'
    } else {
      normalizedOriginalPrice = parsedOriginal.value
    }
  }

  const parsedStock = parseNonNegativeInventory(stockQuantity)
  if (!parsedStock.valid) {
    errors.stockQuantity =
      'Stock quantity must be a whole number (0 or greater).'
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors,
    normalized: {
      sku: normalizedSku,
      name: trimmedName,
      category: trimmedCategory,
      description: trimmedDescription || null,
      price: parsedPrice.valid ? parsedPrice.value : 0,
      originalPrice: normalizedOriginalPrice,
      stockQuantity: parsedStock.valid ? parsedStock.value : 0,
      isActive: Boolean(isActive),
    },
  }
}
