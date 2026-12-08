import { supabase } from '../lib/supabaseClient.js'
import { formatDisplayDate } from './customerLoyaltyService.js'

function resolveClient(supabaseClient) {
  const client = supabaseClient ?? supabase
  if (!client) {
    throw new Error('Supabase client is not initialized.')
  }
  return client
}

export function normalizeRedemptionRow(row) {
  const rawStatus = String(row?.status || 'redeemed').toLowerCase()
  let status = 'Redeemed'
  if (rawStatus === 'pending') {
    status = 'Pending Pickup'
  } else if (rawStatus === 'cancelled') {
    status = 'Cancelled'
  }

  const displayDate =
    rawStatus === 'redeemed' && row?.redeemed_at
      ? formatDisplayDate(row.redeemed_at)
      : formatDisplayDate(row?.requested_at || row?.redeemed_at)

  return {
    id: row?.id,
    customerRewardId: row?.customer_reward_id,
    redemptionRef: row?.redemption_ref ?? '—',
    qrExpiresAt: row?.qr_expires_at ?? null,
    qrExpiresDisplay: row?.qr_expires_at
      ? formatDisplayDate(row.qr_expires_at)
      : '—',
    isQrExpired:
      rawStatus === 'pending' &&
      Boolean(row?.qr_expires_at) &&
      new Date(row.qr_expires_at).getTime() <= Date.now(),
    voucherCode: row?.customer_reward?.voucher_code ?? '—',
    customerId: row?.customer?.member_code ?? row?.customer_id ?? '—',
    customerName: row?.customer?.full_name ?? 'Showroom Member',
    customerPhone: row?.customer?.mobile_number ?? row?.customer?.phone ?? '',
    giftTitle: row?.reward_title_snapshot ?? row?.reward?.title ?? 'Milestone Gift',
    giftImageUrl: row?.reward_image_url_snapshot ?? row?.reward?.image_url ?? '',
    stampsUsed: Number(
      row?.milestone_stamps_snapshot ?? row?.reward?.milestone_stamps ?? 0
    ),
    tierCode: row?.tier_code_snapshot ?? row?.reward?.tier_code ?? '',
    date: displayDate,
    requestedAt: row?.requested_at ? formatDisplayDate(row.requested_at) : null,
    redeemedAt: row?.redeemed_at ? formatDisplayDate(row.redeemed_at) : null,
    cancelledAt: row?.cancelled_at ? formatDisplayDate(row.cancelled_at) : null,
    cancelReason: row?.cancel_reason ?? null,
    authorizedByName: row?.authorizer?.full_name ?? null,
    rawStatus,
    status,
    notes:
      row?.notes ||
      (rawStatus === 'pending'
        ? 'Awaiting showroom counter verification & handover'
        : rawStatus === 'cancelled'
          ? 'Cancelled due to stamp reversal or showroom adjustment'
          : 'Authorized at showroom counter'),
  }
}

export async function fetchRedemptionRequests({ supabaseClient } = {}) {
  const client = resolveClient(supabaseClient)

  const { data, error } = await client
    .from('redemptions')
    .select(
      `
      id,
      customer_reward_id,
      customer_id,
      reward_id,
      authorized_by,
      redemption_ref,
      qr_expires_at,
      consumed_at,
      cancelled_at,
      cancel_reason,
      status,
      requested_at,
      redeemed_at,
      notes,
      reward_title_snapshot,
      reward_image_url_snapshot,
      milestone_stamps_snapshot,
      tier_code_snapshot,
      customer:profiles!redemptions_customer_id_fkey (
        id,
        full_name,
        member_code,
        mobile_number
      ),
      authorizer:profiles!redemptions_authorized_by_fkey (
        id,
        full_name
      ),
      customer_reward:customer_rewards!redemptions_customer_reward_id_fkey (
        id,
        voucher_code,
        status
      ),
      reward:rewards!redemptions_reward_id_fkey (
        id,
        title,
        image_url,
        milestone_stamps,
        tier_code
      )
    `
    )
    .order('requested_at', { ascending: false })

  if (error) {
    throw new Error(
      error.message || 'Unable to load redemption requests from Supabase.'
    )
  }

  return (data ?? []).map(normalizeRedemptionRow)
}

export async function approvePendingRedemption({
  supabaseClient,
  customerRewardId,
  notes = '',
} = {}) {
  if (!customerRewardId) {
    throw new Error('Customer reward identifier is required to authorize handover.')
  }

  const client = resolveClient(supabaseClient)
  const trimmedNotes = String(notes || '').trim()

  const { data, error } = await client.rpc('redeem_customer_reward', {
    p_customer_reward_id: customerRewardId,
    p_notes: trimmedNotes || null,
  })

  if (error) {
    throw new Error(
      error.message || 'Unable to authorize gift handover right now.'
    )
  }

  return data
}
