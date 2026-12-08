import { supabase } from '../lib/supabaseClient.js'
import {
  TIER_BY_MILESTONE,
  getGiftAvailability,
  parseNonNegativeInventory,
  validateGiftImageFile,
} from '../utils/giftValidation.js'

const GIFT_BUCKET = 'gift-images'

function resolveClient(supabaseClient) {
  const client = supabaseClient ?? supabase
  if (!client) {
    throw new Error('Supabase client is not initialized.')
  }
  return client
}

/**
 * Translate PostgreSQL & Supabase Storage errors for Gift Management into safe UX messages.
 */
export function mapGiftManagementError(error) {
  const code = error?.code ?? ''
  const rawMessage = String(error?.message ?? '')
  const lower = rawMessage.toLowerCase()

  if (code === '23503' || lower.includes('linked to customer reward')) {
    return new Error(
      rawMessage.includes('Cannot delete gift')
        ? rawMessage
        : 'Cannot delete this gift because customer rewards or redemptions already reference it. Deactivate it instead to preserve reward history.'
    )
  }

  if (code === '23505') {
    if (lower.includes('uq_rewards_active_milestone') || lower.includes('uq_rewards_active_tier')) {
      return new Error(
        'Only one active gift is allowed per milestone (3, 6, or 9 stamps). Deactivate the existing active gift first.'
      )
    }
    if (lower.includes('voucher_prefix')) {
      return new Error(
        'This voucher prefix is already used by another gift. Choose a unique voucher prefix.'
      )
    }
    return new Error('A gift with these unique details already exists.')
  }

  if (code === '23514' || lower.includes('chk_rewards_stock')) {
    return new Error('Available quantity cannot be negative.')
  }

  if (code === '42501' || lower.includes('row-level security') || lower.includes('not authorized')) {
    return new Error(
      'Authorization denied: only active showroom owner accounts may add, edit, upload images for, or delete gifts.'
    )
  }

  if (lower.includes('mime type') || lower.includes('exceeded the maximum allowed size')) {
    return new Error(
      'Image upload rejected by storage policy: file must be JPG, PNG, or WebP and 2 MB or smaller.'
    )
  }

  if (rawMessage) {
    return new Error(rawMessage)
  }

  return new Error('Unable to complete gift operation. Please try again.')
}

/**
 * Fetch all gifts (active & inactive) with linked customer_rewards and redemptions counts.
 */
export async function fetchGiftsWithStats({ supabaseClient } = {}) {
  const client = resolveClient(supabaseClient)

  const [
    { data: rewardsRows, error: rewardsErr },
    { data: crRows, error: crErr },
    { data: redemptionRows, error: redErr },
  ] = await Promise.all([
    client
      .from('rewards')
      .select(
        'id, milestone_stamps, tier_code, title, description, voucher_prefix, stock_quantity, is_active, image_url, image_path, created_at, updated_at'
      )
      .order('milestone_stamps', { ascending: true })
      .order('is_active', { ascending: false })
      .order('created_at', { ascending: false }),
    client.from('customer_rewards').select('id, reward_id, status'),
    client.from('redemptions').select('id, reward_id'),
  ])

  if (rewardsErr) throw mapGiftManagementError(rewardsErr)
  if (crErr) throw mapGiftManagementError(crErr)
  if (redErr) throw mapGiftManagementError(redErr)

  const linkedByReward = new Map()
  const unlockedByReward = new Map()
  for (const row of crRows ?? []) {
    linkedByReward.set(row.reward_id, (linkedByReward.get(row.reward_id) ?? 0) + 1)
    if (row.status === 'unlocked') {
      unlockedByReward.set(
        row.reward_id,
        (unlockedByReward.get(row.reward_id) ?? 0) + 1
      )
    }
  }

  const redeemedByReward = new Map()
  for (const row of redemptionRows ?? []) {
    redeemedByReward.set(
      row.reward_id,
      (redeemedByReward.get(row.reward_id) ?? 0) + 1
    )
  }

  return (rewardsRows ?? []).map((row) => {
    const linkedCustomerRewards = linkedByReward.get(row.id) ?? 0
    const redeemedCount = redeemedByReward.get(row.id) ?? 0
    const unlockedPendingCount = unlockedByReward.get(row.id) ?? 0

    return {
      id: row.id,
      milestoneStamps: Number(row.milestone_stamps),
      tierCode: row.tier_code,
      title: row.title,
      description: row.description,
      voucherPrefix: row.voucher_prefix,
      stockQuantity: Number(row.stock_quantity ?? 0),
      isActive: Boolean(row.is_active),
      imageUrl: row.image_url ?? '',
      imagePath: row.image_path ?? '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      linkedCustomerRewards,
      unlockedPendingCount,
      redeemedCount,
      canDelete: linkedCustomerRewards === 0 && redeemedCount === 0,
      availabilityStatus: getGiftAvailability({
        isActive: Boolean(row.is_active),
        stockQuantity: Number(row.stock_quantity ?? 0),
      }),
    }
  })
}

/**
 * Validate and upload a gift image into the Supabase Storage `gift-images` bucket.
 */
export async function uploadGiftImage({ supabaseClient, file }) {
  const check = validateGiftImageFile(file)
  if (!check.valid) {
    throw new Error(check.error)
  }

  const client = resolveClient(supabaseClient)
  const ext = String(file.name).split('.').pop().toLowerCase()
  const uniqueSlug =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  const objectPath = `gifts/${uniqueSlug}.${ext}`

  const { error: uploadErr } = await client.storage
    .from(GIFT_BUCKET)
    .upload(objectPath, file, {
      contentType: file.type,
      upsert: false,
      cacheControl: '3600',
    })

  if (uploadErr) {
    throw mapGiftManagementError(uploadErr)
  }

  const { data: urlData } = client.storage.from(GIFT_BUCKET).getPublicUrl(objectPath)

  return {
    imageUrl: urlData?.publicUrl ?? '',
    imagePath: objectPath,
  }
}

/**
 * Create a new gift milestone record (owner-only via RLS).
 */
export async function createGift({
  supabaseClient,
  title,
  description,
  milestoneStamps,
  voucherPrefix,
  stockQuantity,
  isActive = true,
  imageUrl = null,
  imagePath = null,
}) {
  const parsedStock = parseNonNegativeInventory(stockQuantity)
  if (!parsedStock.valid) {
    throw new Error('Available quantity must be 0 or greater.')
  }

  const milestone = Number(milestoneStamps)
  const client = resolveClient(supabaseClient)

  const { data, error } = await client
    .from('rewards')
    .insert({
      milestone_stamps: milestone,
      tier_code: TIER_BY_MILESTONE[milestone] ?? 'GIFT',
      title: String(title ?? '').trim(),
      description: String(description ?? '').trim(),
      voucher_prefix: String(voucherPrefix ?? '').trim().toUpperCase(),
      stock_quantity: parsedStock.value,
      is_active: Boolean(isActive),
      image_url: imageUrl || null,
      image_path: imagePath || null,
    })
    .select('*')
    .single()

  if (error) {
    throw mapGiftManagementError(error)
  }

  return data
}

/**
 * Update an existing gift without breaking historical redemption records.
 */
export async function updateGift({
  supabaseClient,
  giftId,
  title,
  description,
  milestoneStamps,
  voucherPrefix,
  stockQuantity,
  isActive,
  imageUrl,
  imagePath,
}) {
  if (!giftId) {
    throw new Error('Gift ID is required to update.')
  }

  const parsedStock = parseNonNegativeInventory(stockQuantity)
  if (!parsedStock.valid) {
    throw new Error('Available quantity must be 0 or greater.')
  }

  const milestone = Number(milestoneStamps)
  const client = resolveClient(supabaseClient)

  const { data, error } = await client
    .from('rewards')
    .update({
      milestone_stamps: milestone,
      tier_code: TIER_BY_MILESTONE[milestone] ?? 'GIFT',
      title: String(title ?? '').trim(),
      description: String(description ?? '').trim(),
      voucher_prefix: String(voucherPrefix ?? '').trim().toUpperCase(),
      stock_quantity: parsedStock.value,
      is_active: Boolean(isActive),
      image_url: imageUrl || null,
      image_path: imagePath || null,
    })
    .eq('id', giftId)
    .select('*')
    .single()

  if (error) {
    throw mapGiftManagementError(error)
  }

  return data
}

/**
 * Delete an unlinked gift. Rejected by DB if any customer_rewards or redemptions exist.
 */
export async function deleteGift({ supabaseClient, giftId, imagePath = null }) {
  if (!giftId) {
    throw new Error('Gift ID is required to delete.')
  }

  const client = resolveClient(supabaseClient)
  const { error } = await client.from('rewards').delete().eq('id', giftId)

  if (error) {
    throw mapGiftManagementError(error)
  }

  if (imagePath) {
    await client.storage.from(GIFT_BUCKET).remove([imagePath]).catch(() => {})
  }
}
