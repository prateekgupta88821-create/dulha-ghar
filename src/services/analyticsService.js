import { supabase } from '../lib/supabaseClient.js'
import { formatInr } from '../utils/purchaseValidation.js'
import { formatDisplayDate } from './customerLoyaltyService.js'

function resolveClient(supabaseClient) {
  const client = supabaseClient ?? supabase
  if (!client) {
    throw new Error('Supabase client is not initialized.')
  }
  return client
}

function toIsoDate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getPresetDateRange(preset, referenceDate = new Date()) {
  const end = new Date(referenceDate)
  const endDate = toIsoDate(end)

  if (preset === 'last_30_days') {
    const start = new Date(end)
    start.setDate(start.getDate() - 29)
    return { startDate: toIsoDate(start), endDate }
  }

  if (preset === 'last_12_months') {
    const start = new Date(end.getFullYear(), end.getMonth() - 11, 1)
    return { startDate: toIsoDate(start), endDate }
  }

  if (preset === 'year_to_date') {
    const start = new Date(end.getFullYear(), 0, 1)
    return { startDate: toIsoDate(start), endDate }
  }

  if (preset === 'all_time') {
    return { startDate: '2024-01-01', endDate }
  }

  // Default: last 6 calendar months
  const start = new Date(end.getFullYear(), end.getMonth() - 5, 1)
  return { startDate: toIsoDate(start), endDate }
}

export function validateDateRange(startDate, endDate) {
  if (startDate && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    return 'Start date must be in YYYY-MM-DD format.'
  }
  if (endDate && !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    return 'End date must be in YYYY-MM-DD format.'
  }
  if (startDate && endDate && startDate > endDate) {
    return 'Start date cannot be later than end date.'
  }
  return ''
}

export function normalizeAnalyticsPayload(raw) {
  const dateRange = {
    startDate: raw?.date_range?.start_date ?? '',
    endDate: raw?.date_range?.end_date ?? '',
  }

  const cr = raw?.customer_registrations ?? {}
  const customerRegistrations = {
    totalRegistered: Number(cr.total_registered ?? 0),
    activeCustomers: Number(cr.active_customers ?? 0),
    inactiveCustomers: Number(cr.inactive_customers ?? 0),
    newInPeriod: Number(cr.new_in_period ?? 0),
  }

  const ps = raw?.purchase_summary ?? {}
  const purchaseSummary = {
    validPurchases: Number(ps.valid_purchases ?? 0),
    validRevenue: Number(ps.valid_revenue ?? 0),
    validRevenueFormatted: formatInr(ps.valid_revenue ?? 0),
    averageOrderValue: Number(ps.average_order_value ?? 0),
    averageOrderValueFormatted: formatInr(ps.average_order_value ?? 0),
    pendingPurchases: Number(ps.pending_purchases ?? 0),
    refundedPurchases: Number(ps.refunded_purchases ?? 0),
    cancelledPurchases: Number(ps.cancelled_purchases ?? 0),
    reversedPurchases: Number(ps.reversed_purchases ?? 0),
    reversedRevenue: Number(ps.reversed_revenue ?? 0),
    reversedRevenueFormatted: formatInr(ps.reversed_revenue ?? 0),
    lifetimeValidPurchases: Number(ps.lifetime_valid_purchases ?? 0),
    lifetimeValidRevenue: Number(ps.lifetime_valid_revenue ?? 0),
    lifetimeValidRevenueFormatted: formatInr(ps.lifetime_valid_revenue ?? 0),
  }

  const monthlySeries = (
    Array.isArray(raw?.monthly_purchases) ? raw.monthly_purchases : []
  ).map((row) => ({
    monthKey: row.month_key ?? '',
    month: row.month_label ?? row.month_short ?? '',
    monthShort: row.month_short ?? '',
    purchases: Number(row.valid_purchases ?? 0),
    revenueValue: Number(row.valid_revenue ?? 0),
    revenue: formatInr(row.valid_revenue ?? 0),
    reversedPurchases: Number(row.reversed_purchases ?? 0),
    stampsIssued: Number(row.stamps_issued ?? 0),
    stampsReversed: Number(row.stamps_reversed ?? 0),
    registrations: Number(row.registrations ?? 0),
  }))

  const ss = raw?.stamp_statistics ?? {}
  const stampStatistics = {
    issuedInPeriod: Number(ss.issued_in_period ?? 0),
    activeInPeriod: Number(ss.active_in_period ?? 0),
    reversedInPeriod: Number(ss.reversed_in_period ?? 0),
    lifetimeIssued: Number(ss.lifetime_issued ?? 0),
    lifetimeActive: Number(ss.lifetime_active ?? 0),
    lifetimeReversed: Number(ss.lifetime_reversed ?? 0),
    avgStampsPerActiveMember: Number(ss.avg_stamps_per_active_member ?? 0),
  }

  const re = raw?.reward_eligibility ?? {}
  const rewardEligibility = {
    cohorts: (Array.isArray(re.cohorts) ? re.cohorts : []).map((c) => ({
      label: c.label ?? '',
      count: Number(c.count ?? 0),
      sharePercent: Number(c.share_percent ?? 0),
    })),
    byMilestone: (Array.isArray(re.by_milestone) ? re.by_milestone : []).map(
      (m) => ({
        milestoneStamps: Number(m.milestone_stamps ?? 0),
        tierCode: m.tier_code ?? '',
        giftTitle: m.gift_title ?? '',
        unlockedCount: Number(m.unlocked_count ?? 0),
        pendingCount: Number(m.pending_count ?? 0),
        redeemedCount: Number(m.redeemed_count ?? 0),
        revokedCount: Number(m.revoked_count ?? 0),
        totalEligible: Number(m.total_eligible ?? 0),
        unlockedInPeriod: Number(m.unlocked_in_period ?? 0),
      })
    ),
  }

  const gr = raw?.gift_redemptions ?? {}
  const giftRedemptions = {
    totalActiveRewards: Number(gr.total_active_rewards ?? 0),
    pendingCount: Number(gr.pending_count ?? 0),
    redeemedInPeriod: Number(gr.redeemed_in_period ?? 0),
    cancelledInPeriod: Number(gr.cancelled_in_period ?? 0),
    requestedInPeriod: Number(gr.requested_in_period ?? 0),
    lifetimeRedeemed: Number(gr.lifetime_redeemed ?? 0),
    redemptionRatePercent: Number(gr.redemption_rate_percent ?? 0),
    byTier: (Array.isArray(gr.by_tier) ? gr.by_tier : []).map((t) => ({
      milestoneStamps: Number(t.milestone_stamps ?? 0),
      tierCode: t.tier_code ?? '',
      giftTitle: t.gift_title ?? '',
      pendingCount: Number(t.pending_count ?? 0),
      redeemedInPeriod: Number(t.redeemed_in_period ?? 0),
      lifetimeRedeemed: Number(t.lifetime_redeemed ?? 0),
      cancelledInPeriod: Number(t.cancelled_in_period ?? 0),
    })),
  }

  const inv = raw?.inventory_report ?? {}
  const invSum = inv.summary ?? {}
  const inventoryReport = {
    gifts: (Array.isArray(inv.gifts) ? inv.gifts : []).map((g) => ({
      id: g.id,
      tierCode: g.tier_code ?? '',
      milestoneStamps: Number(g.milestone_stamps ?? 0),
      title: g.title ?? '',
      stockQuantity: Number(g.stock_quantity ?? 0),
      pendingReserved: Number(g.pending_reserved ?? 0),
      availableStock: Number(g.available_stock ?? 0),
      redeemedCount: Number(g.redeemed_count ?? 0),
      isActive: Boolean(g.is_active),
      availabilityStatus: g.availability_status ?? 'In Stock',
    })),
    products: (Array.isArray(inv.products) ? inv.products : []).map((p) => ({
      id: p.id,
      sku: p.sku ?? '',
      name: p.name ?? '',
      category: p.category ?? '',
      price: Number(p.price ?? 0),
      priceFormatted: formatInr(p.price ?? 0),
      stockQuantity: Number(p.stock_quantity ?? 0),
      isActive: Boolean(p.is_active),
      availabilityStatus: p.availability_status ?? 'In Stock',
    })),
    summary: {
      activeGiftsCount: Number(invSum.active_gifts_count ?? 0),
      lowStockGiftsCount: Number(invSum.low_stock_gifts_count ?? 0),
      outOfStockGiftsCount: Number(invSum.out_of_stock_gifts_count ?? 0),
      totalGiftUnitsOnHand: Number(invSum.total_gift_units_on_hand ?? 0),
      totalGiftUnitsReserved: Number(invSum.total_gift_units_reserved ?? 0),
      totalGiftUnitsAvailable: Number(invSum.total_gift_units_available ?? 0),
      activeProductsCount: Number(invSum.active_products_count ?? 0),
      totalProductUnits: Number(invSum.total_product_units ?? 0),
      lowStockProductsCount: Number(invSum.low_stock_products_count ?? 0),
      outOfStockProductsCount: Number(invSum.out_of_stock_products_count ?? 0),
    },
  }

  const rc = raw?.repeat_customers ?? {}
  const repeatCustomers = {
    repeatCustomerCount: Number(rc.repeat_customer_count ?? 0),
    singlePurchaseCount: Number(rc.single_purchase_count ?? 0),
    zeroPurchaseCount: Number(rc.zero_purchase_count ?? 0),
    buyingCustomersCount: Number(rc.buying_customers_count ?? 0),
    periodRepeatBuyers: Number(rc.period_repeat_buyers ?? 0),
    repeatRatePercent: Number(rc.repeat_rate_percent ?? 0),
    overallRepeatPercent: Number(rc.overall_repeat_percent ?? 0),
    topRepeatCustomers: (
      Array.isArray(rc.top_repeat_customers) ? rc.top_repeat_customers : []
    ).map((c) => ({
      customerId: c.customer_id,
      memberCode: c.member_code ?? '',
      fullName: c.full_name ?? '',
      validPurchasesCount: Number(c.valid_purchases_count ?? 0),
      totalValidSpend: Number(c.total_valid_spend ?? 0),
      totalValidSpendFormatted: formatInr(c.total_valid_spend ?? 0),
      activeStamps: Number(c.active_stamps ?? 0),
      rewardsUnlockedCount: Number(c.rewards_unlocked_count ?? 0),
      lastPurchaseDate: formatDisplayDate(c.last_purchase_at),
    })),
  }

  const act = raw?.recent_activity ?? {}
  const recentActivity = {
    recentPurchases: (
      Array.isArray(act.recent_purchases) ? act.recent_purchases : []
    ).map((p) => ({
      id: p.id,
      receiptNumber: p.bill_number ?? '',
      customerName: p.customer_name ?? '',
      customerId: p.member_code ?? '',
      items: p.items_summary ?? 'Showroom Purchase',
      amount: formatInr(p.total_amount ?? 0),
      stampsAwarded: Number(p.stamps_awarded ?? 0),
      verificationStatus:
        p.status === 'verified'
          ? 'Verified'
          : p.status === 'pending'
            ? 'Pending'
            : p.status === 'refunded'
              ? 'Refunded'
              : 'Cancelled',
    })),
    recentRegistrations: (
      Array.isArray(act.recent_registrations) ? act.recent_registrations : []
    ).map((r) => ({
      id: r.id,
      memberCode: r.member_code ?? '',
      fullName: r.full_name ?? '',
      joinedAt: formatDisplayDate(r.created_at),
    })),
    recentStamps: (
      Array.isArray(act.recent_stamps) ? act.recent_stamps : []
    ).map((s) => ({
      id: s.id,
      customerName: s.customer_name ?? '',
      billNumber: s.bill_number ?? '',
      status: s.status === 'active' ? 'Active' : 'Voided',
      stampsDelta: s.status === 'active' ? '+1 Stamp' : 'Reversed',
      issuedBy: s.issued_by_name ?? 'Showroom Staff',
      timestamp: formatDisplayDate(s.created_at),
    })),
    recentRedemptions: (
      Array.isArray(act.recent_redemptions) ? act.recent_redemptions : []
    ).map((rd) => ({
      id: rd.id,
      customerName: rd.customer_name ?? '',
      giftTitle: rd.gift_title ?? '',
      voucherCode: rd.voucher_code ?? '',
      status:
        rd.status === 'pending'
          ? 'Pending Pickup'
          : rd.status === 'cancelled'
            ? 'Cancelled'
            : 'Redeemed',
      date: formatDisplayDate(rd.display_date),
    })),
  }

  return {
    dateRange,
    customerRegistrations,
    purchaseSummary,
    monthlySeries,
    stampStatistics,
    rewardEligibility,
    giftRedemptions,
    inventoryReport,
    repeatCustomers,
    recentActivity,
  }
}

export async function fetchAdminAnalyticsReport({
  supabaseClient,
  startDate = null,
  endDate = null,
} = {}) {
  const dateErr = validateDateRange(startDate, endDate)
  if (dateErr) {
    throw new Error(dateErr)
  }

  const client = resolveClient(supabaseClient)
  const { data, error } = await client.rpc('get_admin_analytics_report', {
    p_start_date: startDate || null,
    p_end_date: endDate || null,
  })

  if (error) {
    if (error.code === '42501') {
      throw new Error(
        'Access denied: only authenticated showroom owners may view analytics reports.'
      )
    }
    throw new Error(
      error.message || 'Unable to load analytics data from PostgreSQL.'
    )
  }

  return normalizeAnalyticsPayload(data)
}
