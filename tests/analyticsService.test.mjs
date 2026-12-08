import test from 'node:test'
import assert from 'node:assert/strict'
import {
  fetchAdminAnalyticsReport,
  getPresetDateRange,
  normalizeAnalyticsPayload,
  validateDateRange,
} from '../src/services/analyticsService.js'

test('getPresetDateRange and validateDateRange enforce valid chronological bounds', () => {
  const ref = new Date(2026, 11, 8) // 2026-12-08
  assert.deepEqual(getPresetDateRange('last_30_days', ref), {
    startDate: '2026-11-09',
    endDate: '2026-12-08',
  })
  assert.deepEqual(getPresetDateRange('last_6_months', ref), {
    startDate: '2026-07-01',
    endDate: '2026-12-08',
  })
  assert.deepEqual(getPresetDateRange('year_to_date', ref), {
    startDate: '2026-01-01',
    endDate: '2026-12-08',
  })

  assert.equal(validateDateRange('2026-12-01', '2026-12-08'), '')
  assert.match(
    validateDateRange('2026-12-10', '2026-12-08'),
    /cannot be later/i
  )
  assert.match(validateDateRange('bad-date', '2026-12-08'), /YYYY-MM-DD/)
})

test('normalizeAnalyticsPayload shapes all 8 analytics domains accurately', () => {
  const normalized = normalizeAnalyticsPayload({
    date_range: { start_date: '2026-07-01', end_date: '2026-12-08' },
    customer_registrations: {
      total_registered: 45,
      active_customers: 42,
      inactive_customers: 3,
      new_in_period: 18,
    },
    purchase_summary: {
      valid_purchases: 32,
      valid_revenue: 128000,
      average_order_value: 4000,
      pending_purchases: 2,
      refunded_purchases: 3,
      cancelled_purchases: 1,
      reversed_purchases: 4,
      reversed_revenue: 14000,
      lifetime_valid_purchases: 80,
      lifetime_valid_revenue: 320000,
    },
    monthly_purchases: [
      {
        month_key: '2026-12',
        month_label: 'Dec 26',
        month_short: 'Dec',
        valid_purchases: 10,
        valid_revenue: 42500,
        reversed_purchases: 1,
        stamps_issued: 11,
        stamps_reversed: 1,
        registrations: 6,
      },
    ],
    stamp_statistics: {
      issued_in_period: 36,
      active_in_period: 32,
      reversed_in_period: 4,
      lifetime_issued: 88,
      lifetime_active: 80,
      lifetime_reversed: 8,
      avg_stamps_per_active_member: 1.9,
    },
    reward_eligibility: {
      cohorts: [
        { label: '0 Stamps (Getting Started)', count: 20, share_percent: 47.6 },
      ],
      by_milestone: [
        {
          milestone_stamps: 3,
          tier_code: 'GIFT',
          gift_title: 'Silk Pocket Square',
          unlocked_count: 4,
          pending_count: 2,
          redeemed_count: 6,
          revoked_count: 1,
          total_eligible: 12,
          unlocked_in_period: 5,
        },
      ],
    },
    gift_redemptions: {
      total_active_rewards: 3,
      pending_count: 2,
      redeemed_in_period: 5,
      cancelled_in_period: 1,
      requested_in_period: 8,
      lifetime_redeemed: 14,
      redemption_rate_percent: 58.3,
      by_tier: [
        {
          milestone_stamps: 3,
          tier_code: 'GIFT',
          gift_title: 'Silk Pocket Square',
          pending_count: 2,
          redeemed_in_period: 3,
          lifetime_redeemed: 9,
          cancelled_in_period: 1,
        },
      ],
    },
    inventory_report: {
      gifts: [
        {
          id: 'rew-3',
          tier_code: 'GIFT',
          milestone_stamps: 3,
          title: 'Silk Pocket Square',
          stock_quantity: 5,
          pending_reserved: 2,
          available_stock: 3,
          redeemed_count: 9,
          is_active: true,
          availability_status: 'Low Stock',
        },
      ],
      products: [
        {
          id: 'prod-1',
          sku: 'SHW-101',
          name: 'Royal Ivory Sherwani',
          category: 'Groom Wear',
          price: 25000,
          stock_quantity: 4,
          is_active: true,
          availability_status: 'Low Stock',
        },
      ],
      summary: {
        active_gifts_count: 3,
        low_stock_gifts_count: 1,
        out_of_stock_gifts_count: 0,
        total_gift_units_on_hand: 20,
        total_gift_units_reserved: 2,
        total_gift_units_available: 18,
        active_products_count: 6,
        total_product_units: 40,
        low_stock_products_count: 1,
        out_of_stock_products_count: 0,
      },
    },
    repeat_customers: {
      repeat_customer_count: 12,
      single_purchase_count: 18,
      zero_purchase_count: 15,
      buying_customers_count: 30,
      period_repeat_buyers: 7,
      repeat_rate_percent: 40.0,
      overall_repeat_percent: 26.7,
      top_repeat_customers: [
        {
          customer_id: 'c-1',
          member_code: 'DG-007',
          full_name: 'Karanveer Singh',
          valid_purchases_count: 5,
          total_valid_spend: 31000,
          active_stamps: 5,
          rewards_unlocked_count: 1,
          last_purchase_at: '2026-12-07T14:00:00Z',
        },
      ],
    },
    recent_activity: {
      recent_purchases: [],
      recent_registrations: [],
      recent_stamps: [],
      recent_redemptions: [],
    },
  })

  assert.equal(normalized.customerRegistrations.activeCustomers, 42)
  assert.equal(normalized.purchaseSummary.validPurchases, 32)
  assert.equal(normalized.purchaseSummary.reversedPurchases, 4)
  assert.equal(normalized.monthlySeries[0].stampsIssued, 11)
  assert.equal(normalized.monthlySeries[0].stampsReversed, 1)
  assert.equal(normalized.stampStatistics.reversedInPeriod, 4)
  assert.equal(normalized.giftRedemptions.redemptionRatePercent, 58.3)
  assert.equal(normalized.inventoryReport.gifts[0].availableStock, 3)
  assert.equal(normalized.inventoryReport.gifts[0].availabilityStatus, 'Low Stock')
  assert.equal(normalized.repeatCustomers.repeatCustomerCount, 12)
  assert.equal(
    normalized.repeatCustomers.topRepeatCustomers[0].validPurchasesCount,
    5
  )
})

test('fetchAdminAnalyticsReport rejects invalid dates and surfaces owner-only RBAC errors', async () => {
  await assert.rejects(
    () =>
      fetchAdminAnalyticsReport({
        supabaseClient: {},
        startDate: '2026-12-08',
        endDate: '2026-12-01',
      }),
    /cannot be later/i
  )

  const forbiddenClient = {
    rpc: async (name, args) => {
      assert.equal(name, 'get_admin_analytics_report')
      assert.deepEqual(args, {
        p_start_date: '2026-07-01',
        p_end_date: '2026-12-08',
      })
      return {
        data: null,
        error: { code: '42501', message: 'permission denied' },
      }
    },
  }

  await assert.rejects(
    () =>
      fetchAdminAnalyticsReport({
        supabaseClient: forbiddenClient,
        startDate: '2026-07-01',
        endDate: '2026-12-08',
      }),
    /showroom owners/i
  )
})
