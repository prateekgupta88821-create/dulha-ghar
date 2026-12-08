import { supabase } from '../lib/supabaseClient.js'
import { formatInr } from '../utils/purchaseValidation.js'

function resolveClient(supabaseClient) {
  const client = supabaseClient ?? supabase
  if (!client) {
    throw new Error('Supabase client is not initialized.')
  }
  return client
}

export function formatShortDate(value) {
  if (!value) return ''
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ''
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  })
}

export function formatDisplayDate(value) {
  if (!value) return '—'
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return '—'
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

/**
 * Transform the server-authoritative `get_my_loyalty_passport()` payload
 * into clean UI view models without recalculating stamp balances client-side.
 */
export function normalizePassportPayload(raw) {
  const totalValidStamps = Number(raw?.total_valid_stamps ?? 0)
  const cardStamps = Number(raw?.card_stamps ?? Math.min(totalValidStamps, 9))
  const maxStamps = Number(raw?.max_stamps ?? 9)
  const overallPercent = Number(raw?.overall_percent ?? 0)
  const nextMilestone =
    raw?.next_milestone === null || raw?.next_milestone === undefined
      ? null
      : Number(raw.next_milestone)
  const stampsToNextMilestone = Number(raw?.stamps_to_next_milestone ?? 0)

  const stamps = (Array.isArray(raw?.stamps) ? raw.stamps : []).map((stamp) => ({
    id: stamp.id,
    stampPosition: stamp.stamp_position,
    purchaseId: stamp.purchase_id,
    billNumber: stamp.bill_number,
    purchaseDate: stamp.purchase_date,
    purchaseDateFormatted: formatDisplayDate(stamp.purchase_date),
    purchaseShortDate: formatShortDate(stamp.purchase_date),
    verifiedAt: stamp.verified_at,
    totalAmount: Number(stamp.total_amount ?? 0),
    amountFormatted: formatInr(stamp.total_amount ?? 0),
    status: stamp.status,
    voidedAt: stamp.voided_at,
    voidReason: stamp.void_reason,
    createdAt: stamp.created_at,
  }))

  const activeByPosition = new Map(
    stamps
      .filter((s) => s.status === 'active' && Number.isInteger(s.stampPosition))
      .map((s) => [s.stampPosition, s])
  )

  const milestoneTargets = [3, 6, 9]
  const milestoneSet = new Set(milestoneTargets)

  const slots = Array.from({ length: maxStamps }, (_, index) => {
    const position = index + 1
    const matchedStamp = activeByPosition.get(position) ?? null
    return {
      position,
      isEarned: Boolean(matchedStamp),
      isMilestone: milestoneSet.has(position),
      stampId: matchedStamp?.id ?? null,
      billNumber: matchedStamp?.billNumber ?? null,
      purchaseDate: matchedStamp?.purchaseDate ?? null,
      purchaseShortDate: matchedStamp?.purchaseShortDate ?? null,
      purchaseDateFormatted: matchedStamp?.purchaseDateFormatted ?? null,
      amountFormatted: matchedStamp?.amountFormatted ?? null,
    }
  })

  const rawMilestones = Array.isArray(raw?.milestones) ? raw.milestones : []
  const milestones = rawMilestones.map((item) => {
    const target = Number(item.milestone_stamps)
    const isUnlocked = Boolean(item.is_unlocked)
    const isPending = Boolean(item.is_pending) || item.reward_status === 'pending_redemption'
    const isRedeemed = Boolean(item.is_redeemed) || item.reward_status === 'redeemed'
    const stockQuantity = Number(item.stock_quantity ?? 0)
    const pendingRequestsCount = Number(item.pending_requests_count ?? 0)
    const availableStock = Math.max(0, stockQuantity - pendingRequestsCount)
    const isAvailableToClaim =
      Boolean(item.is_available_to_claim) && !isPending && !isRedeemed && availableStock > 0
    const stampsRemaining = Number(item.stamps_remaining ?? 0)

    let availabilityLabel = `Locked (${stampsRemaining} left)`
    if (isRedeemed) {
      availabilityLabel = 'Redeemed'
    } else if (isPending) {
      availabilityLabel = 'Pending Pickup'
    } else if (item.reward_status === 'revoked') {
      availabilityLabel = 'Revoked'
    } else if (isAvailableToClaim) {
      availabilityLabel = 'Ready to Claim'
    } else if (isUnlocked && availableStock <= 0) {
      availabilityLabel = 'Out of Stock'
    }

    let validityNote = 'Earned at Dulha Ghar counter'
    if (isRedeemed) {
      validityNote = `Redeemed on ${formatDisplayDate(item.redeemed_at)}`
    } else if (isPending) {
      validityNote = item.requested_at
        ? `Requested ${formatDisplayDate(item.requested_at)} — pending showroom pickup`
        : 'Pending showroom verification & pickup'
    } else if (isAvailableToClaim) {
      validityNote = `${availableStock} available — select to reserve for showroom pickup`
    } else if (isUnlocked) {
      validityNote =
        stockQuantity > 0 && pendingRequestsCount >= stockQuantity
          ? 'All units currently reserved by pending requests'
          : 'Currently out of stock — check showroom desk'
    }

    return {
      id: item.reward_id,
      customerRewardId: item.customer_reward_id ?? null,
      redemptionId: item.redemption_id ?? null,
      redemptionStatus: item.redemption_status ?? null,
      redemptionRef: item.redemption_ref ?? null,
      qrPayload:
        item.qr_payload ??
        (isPending && item.redemption_ref
          ? `STYLESTAMP:REDEEM:${item.redemption_ref}`
          : null),
      qrExpiresAt: item.qr_expires_at ?? null,
      isQrExpired:
        Boolean(item.is_qr_expired) ||
        (isPending &&
          Boolean(item.qr_expires_at) &&
          new Date(item.qr_expires_at).getTime() <= Date.now()),
      requestedAt: item.requested_at ?? null,
      cancelledAt: item.cancelled_at ?? null,
      redemptionNotes: item.redemption_notes ?? '',
      target,
      stampsRequired: target,
      tier: item.tier_code,
      title: item.title,
      description: item.description,
      imageUrl: item.image_url ?? '',
      voucherCode: item.voucher_code ?? null,
      rewardStatus: item.reward_status,
      unlockedAt: item.unlocked_at ?? null,
      redeemedAt: item.redeemed_at ?? null,
      isUnlocked,
      isPending,
      isRedeemed,
      isAvailableToClaim,
      isRewardActive: item.is_reward_active !== false,
      stockQuantity,
      pendingRequestsCount,
      availableStock,
      stampsRemaining,
      availabilityLabel,
      validityNote,
      percent:
        target > 0
          ? Math.min(100, Math.round((totalValidStamps / target) * 100))
          : 0,
    }
  })

  const purchases = (Array.isArray(raw?.purchases) ? raw.purchases : []).map(
    (purchase) => ({
      id: purchase.id,
      receiptNumber: purchase.bill_number,
      date: formatDisplayDate(purchase.purchased_at),
      purchasedAt: purchase.purchased_at,
      verifiedAt: purchase.verified_at,
      itemsSummary: purchase.items_summary || 'Showroom Purchase',
      itemCount: Number(purchase.item_count ?? 0),
      amountFormatted: formatInr(purchase.total_amount ?? 0),
      totalAmount: Number(purchase.total_amount ?? 0),
      paymentMethod: String(purchase.payment_method ?? '').toUpperCase(),
      status: purchase.status,
      stampsEarned:
        purchase.status === 'verified' && purchase.stamp_status === 'active'
          ? 1
          : 0,
      stampStatus: purchase.stamp_status ?? null,
    })
  )

  const redemptions = (Array.isArray(raw?.redemptions) ? raw.redemptions : []).map(
    (item) => {
      const rawStatus = String(item.status || 'redeemed').toLowerCase()
      let statusLabel = 'Redeemed'
      let defaultNotes = 'Authorized at Dulha Ghar showroom counter'

      if (rawStatus === 'pending') {
        statusLabel = 'Pending Pickup'
        defaultNotes = 'Pending showroom verification & handover'
      } else if (rawStatus === 'cancelled') {
        statusLabel = 'Cancelled'
        defaultNotes = 'Cancelled due to stamp reversal or showroom adjustment'
      }

      const displayDate =
        rawStatus === 'redeemed' && item.redeemed_at
          ? formatDisplayDate(item.redeemed_at)
          : formatDisplayDate(item.requested_at || item.redeemed_at)

      return {
        id: item.id,
        customerRewardId: item.customer_reward_id,
        redemptionRef: item.redemption_ref ?? null,
        qrPayload:
          item.qr_payload ??
          (rawStatus === 'pending' && item.redemption_ref
            ? `STYLESTAMP:REDEEM:${item.redemption_ref}`
            : null),
        qrExpiresAt: item.qr_expires_at ?? null,
        isQrExpired:
          Boolean(item.is_qr_expired) ||
          (rawStatus === 'pending' &&
            Boolean(item.qr_expires_at) &&
            new Date(item.qr_expires_at).getTime() <= Date.now()),
        rewardTitle: item.reward_title,
        tierCode: item.tier_code,
        stampsUsed: Number(item.milestone_stamps ?? 0),
        voucherCode: item.voucher_code,
        requestedAt: item.requested_at ? formatDisplayDate(item.requested_at) : null,
        redeemedAt: item.redeemed_at ? formatDisplayDate(item.redeemed_at) : displayDate,
        cancelledAt: item.cancelled_at ? formatDisplayDate(item.cancelled_at) : null,
        displayDate,
        rawStatus,
        status: statusLabel,
        notes: item.notes || defaultNotes,
      }
    }
  )

  return {
    customerId: raw?.customer_id ?? '',
    memberCode: raw?.member_code ?? '',
    fullName: raw?.full_name ?? '',
    totalValidStamps,
    cardStamps,
    maxStamps,
    overallPercent,
    nextMilestone,
    stampsToNextMilestone,
    slots,
    stamps,
    milestones,
    purchases,
    redemptions,
  }
}

/**
 * Fetch the authenticated customer's authoritative stamp card, milestones,
 * purchases, and redemptions from PostgreSQL (`get_my_loyalty_passport`).
 */
export async function fetchMyLoyaltyPassport({ supabaseClient } = {}) {
  const client = resolveClient(supabaseClient)
  const { data, error } = await client.rpc('get_my_loyalty_passport')

  if (error) {
    throw new Error(
      error.message ||
        'Unable to load your Gift Club Passport right now. Please try again.'
    )
  }

  return normalizePassportPayload(data)
}

/**
 * Subscribe to real-time changes on the authenticated customer's stamps,
 * unlocked rewards, and redemptions so UI updates live when stamps are issued.
 */
export function subscribeToMyLoyaltyUpdates({
  supabaseClient,
  customerId,
  onUpdate,
}) {
  if (!customerId || typeof onUpdate !== 'function') {
    return () => {}
  }

  const client = resolveClient(supabaseClient)
  if (typeof client.channel !== 'function') {
    return () => {}
  }

  const channel = client
    .channel(`customer-passport-${customerId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'stamps',
        filter: `customer_id=eq.${customerId}`,
      },
      onUpdate
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'customer_rewards',
        filter: `customer_id=eq.${customerId}`,
      },
      onUpdate
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'redemptions',
        filter: `customer_id=eq.${customerId}`,
      },
      onUpdate
    )
    .subscribe()

  return () => {
    client.removeChannel?.(channel)
  }
}

export function mapRedemptionRequestError(error) {
  const rawMessage = String(error?.message || '')
  const code = String(error?.code || '')

  if (code === '23505' || /already exists|already been redeemed/i.test(rawMessage)) {
    return (
      rawMessage ||
      'A claim request already exists for this milestone. Duplicate claims are not permitted.'
    )
  }

  if (code === '42501' || /sign in|customer accounts/i.test(rawMessage)) {
    return rawMessage || 'Please sign in with an active Gift Club customer account.'
  }

  if (/out of stock|reserved|inactive/i.test(rawMessage)) {
    return rawMessage
  }

  if (/need .* valid stamps/i.test(rawMessage)) {
    return rawMessage
  }

  return (
    rawMessage ||
    'Unable to submit your gift selection right now. Please try again.'
  )
}

/**
 * Submit a customer-initiated pending reward selection request.
 * Does NOT mark the gift as redeemed; creates a 'pending' redemption request
 * and transitions customer_rewards to 'pending_redemption' server-side.
 */
export async function requestRewardRedemption({
  supabaseClient,
  customerRewardId,
  notes = '',
} = {}) {
  if (!customerRewardId) {
    throw new Error('Please choose an unlocked milestone gift before confirming.')
  }

  const client = resolveClient(supabaseClient)
  const trimmedNotes = String(notes || '').trim()

  const { data, error } = await client.rpc('request_reward_redemption', {
    p_customer_reward_id: customerRewardId,
    p_notes: trimmedNotes || null,
  })

  if (error) {
    throw new Error(mapRedemptionRequestError(error))
  }

  return {
    redemptionId: data?.redemption_id ?? null,
    customerRewardId: data?.customer_reward_id ?? customerRewardId,
    rewardId: data?.reward_id ?? null,
    rewardTitle: data?.reward_title ?? 'Milestone Gift',
    milestoneStamps: Number(data?.milestone_stamps ?? 0),
    voucherCode: data?.voucher_code ?? '',
    redemptionRef: data?.redemption_ref ?? '',
    qrPayload:
      data?.qr_payload ??
      (data?.redemption_ref ? `STYLESTAMP:REDEEM:${data.redemption_ref}` : ''),
    qrExpiresAt: data?.qr_expires_at ?? null,
    redemptionStatus: data?.redemption_status ?? 'pending',
    customerRewardStatus: data?.customer_reward_status ?? 'pending_redemption',
    requestedAt: data?.requested_at ?? null,
  }
}
