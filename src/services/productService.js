import { supabase } from '../lib/supabaseClient.js'
import { parseNonNegativeInventory } from '../utils/giftValidation.js'
import { formatInr, parseNonNegativeMoney } from '../utils/purchaseValidation.js'
import {
  getProductAvailability,
  validateProductImageFile,
} from '../utils/productValidation.js'

const PRODUCT_BUCKET = 'product-images'

function resolveClient(supabaseClient) {
  const client = supabaseClient ?? supabase
  if (!client) {
    throw new Error('Supabase client is not initialized.')
  }
  return client
}

/**
 * Normalize a raw `public.products` database row + bill usage counters.
 */
export function normalizeProductRow(row, usageByProduct = new Map()) {
  const usage = usageByProduct.get(row.id) ?? { orders: 0, unitsSold: 0 }
  const price = Number(row.price ?? 0)
  const originalPrice =
    row.original_price !== null && row.original_price !== undefined
      ? Number(row.original_price)
      : null
  const stockQuantity = Number(row.stock_quantity ?? 0)
  const isActive = Boolean(row.is_active)

  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    category: row.category,
    description: row.description ?? '',
    price,
    priceFormatted: formatInr(price),
    originalPrice,
    originalPriceFormatted:
      originalPrice !== null ? formatInr(originalPrice) : '',
    stockQuantity,
    isActive,
    imageUrl: row.image_url ?? '',
    imagePath: row.image_path ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    linkedOrderCount: usage.orders,
    unitsSold: usage.unitsSold,
    canDelete: usage.orders === 0,
    availabilityStatus: getProductAvailability({ isActive, stockQuantity }),
  }
}

/**
 * Translate PostgreSQL & Supabase Storage errors for Product Management into clear messages.
 */
export function mapProductManagementError(error) {
  const code = error?.code ?? ''
  const rawMessage = String(error?.message ?? '')
  const lower = rawMessage.toLowerCase()

  if (
    code === '23505' ||
    lower.includes('products_sku_key') ||
    lower.includes('uq_products_sku_normalized')
  ) {
    return new Error('A product with this SKU already exists. Choose a unique SKU.')
  }

  if (code === '23503' || lower.includes('linked to showroom bill')) {
    return new Error(
      rawMessage.includes('Cannot delete product')
        ? rawMessage
        : 'Cannot delete this product because showroom bill records already reference it. Archive it instead to preserve billing history.'
    )
  }

  if (code === '23514') {
    if (lower.includes('chk_products_stock')) {
      return new Error('Stock quantity cannot be negative.')
    }
    if (lower.includes('chk_products_price') || lower.includes('chk_products_original_price')) {
      return new Error('Product prices must be non-negative.')
    }
    return new Error('Please check product fields and ensure required details are valid.')
  }

  if (
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('not authorized')
  ) {
    return new Error(
      'Authorization denied: only active showroom staff or owner accounts may manage products and product images.'
    )
  }

  if (
    lower.includes('mime type') ||
    lower.includes('exceeded the maximum allowed size')
  ) {
    return new Error(
      'Image upload rejected by storage policy: file must be JPG, PNG, or WebP and 2 MB or smaller.'
    )
  }

  if (rawMessage) {
    return new Error(rawMessage)
  }

  return new Error('Unable to complete product operation. Please try again.')
}

/**
 * Fetch all showroom products (active & archived) with linked purchase_items usage stats.
 */
export async function fetchProductsWithStats({ supabaseClient } = {}) {
  const client = resolveClient(supabaseClient)

  const [{ data: productRows, error: productErr }, { data: itemRows, error: itemErr }] =
    await Promise.all([
      client
        .from('products')
        .select(
          'id, sku, name, category, description, price, original_price, stock_quantity, is_active, image_url, image_path, created_at, updated_at'
        )
        .order('is_active', { ascending: false })
        .order('created_at', { ascending: false }),
      client.from('purchase_items').select('id, product_id, quantity'),
    ])

  if (productErr) throw mapProductManagementError(productErr)
  if (itemErr) throw mapProductManagementError(itemErr)

  const usageByProduct = new Map()
  for (const item of itemRows ?? []) {
    const current = usageByProduct.get(item.product_id) ?? {
      orders: 0,
      unitsSold: 0,
    }
    current.orders += 1
    current.unitsSold += Number(item.quantity ?? 0)
    usageByProduct.set(item.product_id, current)
  }

  return (productRows ?? []).map((row) =>
    normalizeProductRow(row, usageByProduct)
  )
}

/**
 * Validate and upload a product image into the Supabase Storage `product-images` bucket.
 */
export async function uploadProductImage({ supabaseClient, file }) {
  const check = validateProductImageFile(file)
  if (!check.valid) {
    throw new Error(check.error)
  }

  const client = resolveClient(supabaseClient)
  const ext = String(file.name).split('.').pop().toLowerCase()
  const uniqueSlug =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  const objectPath = `products/${uniqueSlug}.${ext}`

  const { error: uploadErr } = await client.storage
    .from(PRODUCT_BUCKET)
    .upload(objectPath, file, {
      contentType: file.type,
      upsert: false,
      cacheControl: '3600',
    })

  if (uploadErr) {
    throw mapProductManagementError(uploadErr)
  }

  const { data: urlData } = client.storage
    .from(PRODUCT_BUCKET)
    .getPublicUrl(objectPath)

  return {
    imageUrl: urlData?.publicUrl ?? '',
    imagePath: objectPath,
  }
}

/**
 * Remove a stored product image path silently when replacing or rolling back uploads.
 */
export async function removeProductImage({ supabaseClient, imagePath }) {
  if (!imagePath) return
  const client = resolveClient(supabaseClient)
  await client.storage.from(PRODUCT_BUCKET).remove([imagePath]).catch(() => {})
}

function parseProductWriteAmounts({ price, originalPrice, stockQuantity }) {
  const parsedPrice = parseNonNegativeMoney(price)
  if (
    price === '' ||
    price === null ||
    price === undefined ||
    !parsedPrice.valid
  ) {
    throw new Error('Selling price must be 0 or greater.')
  }

  let normalizedOriginal = null
  if (
    originalPrice !== '' &&
    originalPrice !== null &&
    originalPrice !== undefined
  ) {
    const parsedOriginal = parseNonNegativeMoney(originalPrice)
    if (!parsedOriginal.valid) {
      throw new Error('Original price must be 0 or greater.')
    }
    normalizedOriginal = parsedOriginal.value
  }

  const parsedStock = parseNonNegativeInventory(stockQuantity)
  if (!parsedStock.valid) {
    throw new Error('Stock quantity must be a whole number (0 or greater).')
  }

  return {
    price: parsedPrice.value,
    originalPrice: normalizedOriginal,
    stockQuantity: parsedStock.value,
  }
}

/**
 * Create a new product record in `public.products`.
 */
export async function createProduct({
  supabaseClient,
  sku,
  name,
  category,
  description = null,
  price,
  originalPrice = null,
  stockQuantity,
  isActive = true,
  imageUrl = null,
  imagePath = null,
}) {
  const amounts = parseProductWriteAmounts({
    price,
    originalPrice,
    stockQuantity,
  })
  const client = resolveClient(supabaseClient)

  const { data, error } = await client
    .from('products')
    .insert({
      sku: String(sku ?? '').trim().toUpperCase(),
      name: String(name ?? '').trim(),
      category: String(category ?? '').trim(),
      description: String(description ?? '').trim() || null,
      price: amounts.price,
      original_price: amounts.originalPrice,
      stock_quantity: amounts.stockQuantity,
      is_active: Boolean(isActive),
      image_url: imageUrl || null,
      image_path: imagePath || null,
    })
    .select('*')
    .single()

  if (error) {
    throw mapProductManagementError(error)
  }

  return normalizeProductRow(data)
}

/**
 * Update an existing product record and clean up any replaced storage image.
 */
export async function updateProduct({
  supabaseClient,
  productId,
  sku,
  name,
  category,
  description = null,
  price,
  originalPrice = null,
  stockQuantity,
  isActive = true,
  imageUrl = null,
  imagePath = null,
  previousImagePath = null,
}) {
  if (!productId) {
    throw new Error('Product ID is required to update.')
  }

  const amounts = parseProductWriteAmounts({
    price,
    originalPrice,
    stockQuantity,
  })
  const client = resolveClient(supabaseClient)

  const { data, error } = await client
    .from('products')
    .update({
      sku: String(sku ?? '').trim().toUpperCase(),
      name: String(name ?? '').trim(),
      category: String(category ?? '').trim(),
      description: String(description ?? '').trim() || null,
      price: amounts.price,
      original_price: amounts.originalPrice,
      stock_quantity: amounts.stockQuantity,
      is_active: Boolean(isActive),
      image_url: imageUrl || null,
      image_path: imagePath || null,
    })
    .eq('id', productId)
    .select('*')
    .single()

  if (error) {
    throw mapProductManagementError(error)
  }

  if (previousImagePath && previousImagePath !== (imagePath || null)) {
    await removeProductImage({
      supabaseClient: client,
      imagePath: previousImagePath,
    })
  }

  return normalizeProductRow(data)
}

/**
 * Archive (`isActive: false`) or restore (`isActive: true`) a product without breaking billing history.
 */
export async function setProductActiveStatus({
  supabaseClient,
  productId,
  isActive,
}) {
  if (!productId) {
    throw new Error('Product ID is required.')
  }

  const client = resolveClient(supabaseClient)
  const { data, error } = await client
    .from('products')
    .update({ is_active: Boolean(isActive) })
    .eq('id', productId)
    .select('*')
    .single()

  if (error) {
    throw mapProductManagementError(error)
  }

  return normalizeProductRow(data)
}

/**
 * Permanently delete an unlinked product (`owner` only via RLS) and clean up its image.
 */
export async function deleteProduct({
  supabaseClient,
  productId,
  imagePath = null,
}) {
  if (!productId) {
    throw new Error('Product ID is required to delete.')
  }

  const client = resolveClient(supabaseClient)
  const { error } = await client.from('products').delete().eq('id', productId)

  if (error) {
    throw mapProductManagementError(error)
  }

  if (imagePath) {
    await removeProductImage({ supabaseClient: client, imagePath })
  }
}
