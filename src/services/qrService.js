import { supabase } from '../lib/supabaseClient.js'

function resolveClient(supabaseClient) {
  const client = supabaseClient ?? supabase
  if (!client) {
    throw new Error('Supabase client is not initialized.')
  }
  return client
}

/**
 * Classifies a scanned QR payload on the client strictly for routing between
 * customer identification and gift redemption endpoints. Authoritative checks
 * always run on the PostgreSQL backend.
 */
export function parseQrPayload(rawValue) {
  const trimmed = String(rawValue || '').trim()
  if (!trimmed) {
    return { kind: 'empty', reference: '', normalizedPayload: '' }
  }

  const upper = trimmed.toUpperCase()
  if (upper.startsWith('STYLESTAMP:ID:')) {
    const token = upper.slice('STYLESTAMP:ID:'.length).trim()
    return {
      kind: token ? 'customer_id' : 'invalid',
      reference: token,
      normalizedPayload: token ? `STYLESTAMP:ID:${token}` : '',
    }
  }

  if (upper.startsWith('DGC-')) {
    return {
      kind: 'customer_id',
      reference: upper,
      normalizedPayload: `STYLESTAMP:ID:${upper}`,
    }
  }

  if (upper.startsWith('STYLESTAMP:REDEEM:')) {
    const ref = upper.slice('STYLESTAMP:REDEEM:'.length).trim()
    return {
      kind: ref ? 'redemption' : 'invalid',
      reference: ref,
      normalizedPayload: ref ? `STYLESTAMP:REDEEM:${ref}` : '',
    }
  }

  if (upper.startsWith('DGR-')) {
    return {
      kind: 'redemption',
      reference: upper,
      normalizedPayload: `STYLESTAMP:REDEEM:${upper}`,
    }
  }

  return { kind: 'invalid', reference: trimmed, normalizedPayload: trimmed }
}

/**
 * Verifies a QR string contains NO sensitive PII or auth secrets before rendering.
 */
export function assertNonSecretQrPayload(payload) {
  const value = String(payload || '')
  if (!value) {
    throw new Error('QR payload is empty.')
  }
  if (/@/.test(value) || value.startsWith('eyJ') || /bearer\s+/i.test(value)) {
    throw new Error('QR payload must not contain personal data or auth tokens.')
  }
  if (
    !/^STYLESTAMP:(ID:DGC|REDEEM:DGR)-[A-F0-9]{16,}$/i.test(value)
  ) {
    throw new Error('Unexpected QR payload format.')
  }
  return value
}

export async function getOrIssueCustomerIdQr({
  supabaseClient,
  forceRefresh = false,
  ttlMinutes = 15,
} = {}) {
  const client = resolveClient(supabaseClient)
  const { data, error } = await client.rpc('get_or_issue_customer_id_qr', {
    p_force_refresh: Boolean(forceRefresh),
    p_ttl_minutes: ttlMinutes,
  })

  if (error) {
    throw new Error(
      error.message || 'Unable to generate your identification QR right now.'
    )
  }

  const qrPayload = assertNonSecretQrPayload(data?.qr_payload)

  return {
    token: data?.token ?? '',
    qrPayload,
    memberCode: data?.member_code ?? '',
    expiresAt: data?.expires_at ?? null,
    ttlMinutes: Number(data?.ttl_minutes ?? ttlMinutes),
  }
}

export async function lookupCustomerByQr({ supabaseClient, qrPayload } = {}) {
  const parsed = parseQrPayload(qrPayload)
  if (parsed.kind === 'empty') {
    throw new Error('Scan or enter a customer identification QR code first.')
  }
  if (parsed.kind === 'redemption') {
    throw new Error(
      'This is a gift redemption QR code, not a customer identification QR. Scan it in Gift Redemptions.'
    )
  }
  if (parsed.kind !== 'customer_id') {
    throw new Error('Unrecognized customer identification QR code.')
  }

  const client = resolveClient(supabaseClient)
  const { data, error } = await client.rpc('lookup_customer_by_qr', {
    p_qr_payload: parsed.normalizedPayload,
  })

  if (error) {
    throw new Error(
      error.message || 'Unable to verify this customer identification QR code.'
    )
  }

  return {
    customerId: data?.customer_id ?? '',
    memberCode: data?.member_code ?? '',
    fullName: data?.full_name ?? '',
    mobileNumber: data?.mobile_number ?? '',
    email: data?.email ?? '',
    totalValidStamps: Number(data?.total_valid_stamps ?? 0),
    tokenExpiresAt: data?.token_expires_at ?? null,
    eligibleRewards: Array.isArray(data?.eligible_rewards)
      ? data.eligible_rewards
      : [],
  }
}

export async function validateRedemptionQr({ supabaseClient, qrPayload } = {}) {
  const parsed = parseQrPayload(qrPayload)
  if (parsed.kind === 'empty') {
    throw new Error('Scan or enter a gift redemption QR code first.')
  }
  if (parsed.kind === 'customer_id') {
    throw new Error(
      'This is a customer identification QR code, not a gift redemption QR.'
    )
  }
  if (parsed.kind !== 'redemption') {
    throw new Error('Invalid gift redemption QR format.')
  }

  const client = resolveClient(supabaseClient)
  const { data, error } = await client.rpc('validate_redemption_qr', {
    p_qr_payload: parsed.normalizedPayload,
  })

  if (error) {
    throw new Error(
      error.message || 'Redemption QR code validation failed.'
    )
  }

  return {
    redemptionId: data?.redemption_id ?? '',
    customerRewardId: data?.customer_reward_id ?? '',
    redemptionRef: data?.redemption_ref ?? '',
    voucherCode: data?.voucher_code ?? '',
    qrExpiresAt: data?.qr_expires_at ?? null,
    requestedAt: data?.requested_at ?? null,
    notes: data?.notes ?? '',
    customerId: data?.customer_id ?? '',
    customerName: data?.customer_name ?? '',
    customerMemberCode: data?.customer_member_code ?? '',
    customerMobile: data?.customer_mobile ?? '',
    totalValidStamps: Number(data?.total_valid_stamps ?? 0),
    rewardId: data?.reward_id ?? '',
    giftTitle: data?.gift_title ?? '',
    giftDescription: data?.gift_description ?? '',
    giftImageUrl: data?.gift_image_url ?? '',
    milestoneStamps: Number(data?.milestone_stamps ?? 0),
    tierCode: data?.tier_code ?? '',
    stockQuantity: Number(data?.stock_quantity ?? 0),
    validationStatus: data?.validation_status ?? 'valid_pending',
  }
}

export async function confirmRedemptionByQr({
  supabaseClient,
  qrPayload,
  notes = '',
} = {}) {
  const parsed = parseQrPayload(qrPayload)
  if (parsed.kind !== 'redemption') {
    throw new Error('Invalid gift redemption QR code.')
  }

  const client = resolveClient(supabaseClient)
  const trimmedNotes = String(notes || '').trim()

  const { data, error } = await client.rpc('confirm_redemption_by_qr', {
    p_qr_payload: parsed.normalizedPayload,
    p_notes: trimmedNotes || null,
  })

  if (error) {
    throw new Error(
      error.message || 'Unable to confirm gift redemption right now.'
    )
  }

  return {
    redemptionId: data?.redemption_id ?? '',
    customerRewardId: data?.customer_reward_id ?? '',
    redemptionRef: data?.redemption_ref ?? '',
    voucherCode: data?.voucher_code ?? '',
    customerName: data?.customer_name ?? '',
    customerMemberCode: data?.customer_member_code ?? '',
    giftTitle: data?.gift_title ?? '',
    milestoneStamps: Number(data?.milestone_stamps ?? 0),
    status: data?.status ?? 'redeemed',
    authorizedBy: data?.authorized_by ?? '',
    redeemedAt: data?.redeemed_at ?? null,
  }
}

export async function regenerateRedemptionQr({
  supabaseClient,
  redemptionId,
  ttlMinutes = 10080,
} = {}) {
  if (!redemptionId) {
    throw new Error('Redemption identifier is required to refresh the QR code.')
  }

  const client = resolveClient(supabaseClient)
  const { data, error } = await client.rpc('regenerate_redemption_qr', {
    p_redemption_id: redemptionId,
    p_ttl_minutes: ttlMinutes,
  })

  if (error) {
    throw new Error(
      error.message || 'Unable to generate a fresh redemption QR right now.'
    )
  }

  return {
    redemptionId: data?.redemption_id ?? redemptionId,
    customerRewardId: data?.customer_reward_id ?? '',
    redemptionRef: data?.redemption_ref ?? '',
    qrPayload: assertNonSecretQrPayload(data?.qr_payload),
    qrExpiresAt: data?.qr_expires_at ?? null,
  }
}

export async function cancelPendingRedemption({
  supabaseClient,
  redemptionId,
  reason = '',
} = {}) {
  if (!redemptionId) {
    throw new Error('Redemption identifier is required to cancel the request.')
  }

  const client = resolveClient(supabaseClient)
  const trimmedReason = String(reason || '').trim()

  const { data, error } = await client.rpc('cancel_pending_redemption', {
    p_redemption_id: redemptionId,
    p_reason: trimmedReason || null,
  })

  if (error) {
    throw new Error(
      error.message || 'Unable to cancel this redemption request.'
    )
  }

  return {
    redemptionId: data?.redemption_id ?? redemptionId,
    customerRewardId: data?.customer_reward_id ?? '',
    redemptionStatus: data?.redemption_status ?? 'cancelled',
    customerRewardStatus: data?.customer_reward_status ?? 'unlocked',
    cancelledAt: data?.cancelled_at ?? null,
  }
}
