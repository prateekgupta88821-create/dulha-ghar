import { supabase } from '../lib/supabaseClient.js'

function resolveClient(supabaseClient) {
  const client = supabaseClient ?? supabase
  if (!client) {
    throw new Error('Supabase client is not initialized.')
  }
  return client
}

/**
 * Map PostgreSQL / Supabase RPC errors from purchase verification into clear staff-facing messages.
 * @param {unknown} error
 * @returns {Error}
 */
export function mapPurchaseVerificationError(error) {
  const code = error?.code ?? ''
  const rawMessage = String(error?.message ?? '')
  const lower = rawMessage.toLowerCase()

  if (
    code === '23505' ||
    lower.includes('duplicate bill') ||
    lower.includes('already been recorded') ||
    lower.includes('uq_purchases_bill_number') ||
    lower.includes('purchases_bill_number_key')
  ) {
    if (lower.includes('stamps_purchase_id_key')) {
      return new Error('This purchase has already received its single Gift Club stamp.')
    }
    return new Error(
      rawMessage.includes('already been recorded')
        ? rawMessage
        : 'This bill number has already been recorded. Duplicate bill numbers are not permitted.'
    )
  }

  if (code === '42501' || lower.includes('only authenticated active staff')) {
    return new Error(
      'Authorization failed: only active staff or owner accounts can verify purchases.'
    )
  }

  if (lower.includes('jwt') || lower.includes('not authenticated') || lower.includes('session')) {
    return new Error('Your showroom session has expired. Please sign in again.')
  }

  if (rawMessage) {
    return new Error(rawMessage)
  }

  return new Error('Unable to complete purchase verification. Please check the bill details and try again.')
}

/**
 * Look up active Gift Club customers from the RLS-protected `profiles` table.
 */
export async function searchActiveCustomers({
  supabaseClient,
  query = '',
  limit = 25,
} = {}) {
  const client = resolveClient(supabaseClient)
  let builder = client
    .from('profiles')
    .select('id, member_code, full_name, email, mobile_number, is_active, created_at')
    .eq('role', 'customer')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(limit)

  const sanitized = String(query ?? '')
    .trim()
    .replace(/[,%()]/g, '')

  if (sanitized) {
    builder = builder.or(
      `full_name.ilike.%${sanitized}%,member_code.ilike.%${sanitized}%,mobile_number.ilike.%${sanitized}%,email.ilike.%${sanitized}%`
    )
  }

  const { data, error } = await builder
  if (error) {
    throw mapPurchaseVerificationError(error)
  }
  return data ?? []
}

/**
 * Fetch active stamp count & unlocked rewards for the selected customer.
 */
export async function fetchCustomerLoyaltySnapshot({
  supabaseClient,
  customerId,
}) {
  if (!customerId) return { activeStamps: 0, unlockedRewards: [] }
  const client = resolveClient(supabaseClient)

  const [{ count, error: stampErr }, { data: rewardsData, error: rewardErr }] =
    await Promise.all([
      client
        .from('stamps')
        .select('id', { count: 'exact', head: true })
        .eq('customer_id', customerId)
        .eq('status', 'active'),
      client
        .from('customer_rewards')
        .select('id, voucher_code, status, rewards(milestone_stamps, tier_code, title)')
        .eq('customer_id', customerId)
        .eq('status', 'unlocked'),
    ])

  if (stampErr) throw mapPurchaseVerificationError(stampErr)
  if (rewardErr) throw mapPurchaseVerificationError(rewardErr)

  return {
    activeStamps: count ?? 0,
    unlockedRewards: rewardsData ?? [],
  }
}

/**
 * Fetch active showroom catalog products for verification line items.
 */
export async function fetchActiveProducts({ supabaseClient } = {}) {
  const client = resolveClient(supabaseClient)
  const { data, error } = await client
    .from('products')
    .select('id, sku, name, category, price, stock_quantity, is_active')
    .eq('is_active', true)
    .order('name', { ascending: true })

  if (error) {
    throw mapPurchaseVerificationError(error)
  }
  return data ?? []
}

/**
 * Fetch recent and pending purchases with customer, line items, and linked stamp status.
 */
export async function fetchPurchasesWithDetails({
  supabaseClient,
  limit = 50,
} = {}) {
  const client = resolveClient(supabaseClient)
  const { data, error } = await client
    .from('purchases')
    .select(
      `
      id,
      bill_number,
      customer_id,
      verified_by,
      subtotal_amount,
      discount_amount,
      total_amount,
      payment_method,
      status,
      purchased_at,
      verified_at,
      notes,
      created_at,
      customer:profiles!purchases_customer_id_fkey(id, member_code, full_name, mobile_number, is_active),
      verifier:profiles!purchases_verified_by_fkey(id, full_name, role),
      purchase_items(id, product_id, quantity, unit_price, line_total, products(name, sku)),
      stamps(id, status, issued_by, voided_at, void_reason, created_at)
    `
    )
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    throw mapPurchaseVerificationError(error)
  }

  return (data ?? []).map((row) => ({
    ...row,
    stamp: Array.isArray(row.stamps) ? row.stamps[0] ?? null : row.stamps ?? null,
  }))
}

/**
 * Execute atomic purchase creation, server-side pricing validation, verification,
 * single-stamp generation, and reward milestone recalculation via PostgreSQL RPC.
 * Never inserts directly into `stamps` or `purchases` from the browser.
 */
export async function verifyAndRecordPurchase({
  supabaseClient,
  customerId,
  billNumber,
  billDate,
  paymentMethod,
  items,
  discountAmount = 0,
  clientFinalAmount = null,
  notes = '',
}) {
  const client = resolveClient(supabaseClient)
  const rpcItems = items.map((item) => ({
    product_id: item.productId,
    quantity: Number(item.quantity),
    unit_price:
      item.unitPrice !== undefined && item.unitPrice !== ''
        ? Number(item.unitPrice)
        : undefined,
  }))

  const { data, error } = await client.rpc('verify_and_record_purchase', {
    p_customer_id: customerId,
    p_bill_number: String(billNumber ?? '').trim(),
    p_bill_date: new Date(billDate).toISOString(),
    p_payment_method: String(paymentMethod ?? '').toLowerCase(),
    p_items: rpcItems,
    p_discount_amount: Number(discountAmount || 0),
    p_client_final_amount:
      clientFinalAmount !== null && clientFinalAmount !== undefined
        ? Number(clientFinalAmount)
        : null,
    p_notes: String(notes ?? '').trim() || null,
  })

  if (error) {
    throw mapPurchaseVerificationError(error)
  }

  return data
}

/**
 * Verify an existing pending purchase and issue its stamp (if eligible >= INR 1000).
 */
export async function verifyPendingPurchase({
  supabaseClient,
  purchaseId,
}) {
  const client = resolveClient(supabaseClient)
  const { data, error } = await client.rpc('verify_purchase_and_issue_stamp', {
    p_purchase_id: purchaseId,
  })

  if (error) {
    throw mapPurchaseVerificationError(error)
  }

  return data
}

/**
 * Safely cancel or refund a purchase, restoring stock and voiding any linked stamp.
 */
export async function reversePurchase({
  supabaseClient,
  purchaseId,
  newStatus,
  reason,
}) {
  const client = resolveClient(supabaseClient)
  const { data, error } = await client.rpc('reverse_purchase', {
    p_purchase_id: purchaseId,
    p_new_status: newStatus,
    p_reason: String(reason ?? '').trim() || null,
  })

  if (error) {
    throw mapPurchaseVerificationError(error)
  }

  return data
}
