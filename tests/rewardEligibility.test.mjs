import test from 'node:test'
import assert from 'node:assert/strict'

import { getMilestoneProgress, mapRewardsWithStatus } from '../src/utils/loyaltyHelpers.js'
import { normalizePassportPayload } from '../src/services/customerLoyaltyService.js'
import { verifyAndRecordPurchase } from '../src/services/purchaseVerificationService.js'

const BASE_REWARDS = [
  { id: 'r3', stampsRequired: 3, title: '3 Purchases — GIFT' },
  { id: 'r6', stampsRequired: 6, title: '6 Purchases — SUPER GIFT' },
  { id: 'r9', stampsRequired: 9, title: '9 Purchases — PREMIUM GIFT' },
]

test('reward eligibility milestones behave accurately at 0, 2, 3, 5, 6, 8, and 9 stamps', () => {
  const expectedCheckpoints = [
    { stamps: 0, unlocked: [], next: 3, remaining: 3 },
    { stamps: 2, unlocked: [], next: 3, remaining: 1 },
    { stamps: 3, unlocked: [3], next: 6, remaining: 3 },
    { stamps: 5, unlocked: [3], next: 6, remaining: 1 },
    { stamps: 6, unlocked: [3, 6], next: 9, remaining: 3 },
    { stamps: 8, unlocked: [3, 6], next: 9, remaining: 1 },
    { stamps: 9, unlocked: [3, 6, 9], next: null, remaining: 0 },
  ]

  for (const cp of expectedCheckpoints) {
    const progress = getMilestoneProgress({
      currentStamps: cp.stamps,
      maxStamps: 9,
      milestoneTargets: [3, 6, 9],
    })
    assert.equal(progress.nextMilestone, cp.next, `nextMilestone at ${cp.stamps}`)
    assert.equal(progress.stampsToNextMilestone, cp.remaining, `remaining at ${cp.stamps}`)

    const unlockedTargets = mapRewardsWithStatus({
      rewards: BASE_REWARDS,
      currentStamps: cp.stamps,
    })
      .filter((r) => r.isUnlocked)
      .map((r) => r.stampsRequired)

    assert.deepEqual(unlockedTargets, cp.unlocked, `unlocked targets at ${cp.stamps}`)
  }
})

test('normalizePassportPayload preserves redeemed reward history and cumulative stamp counts', () => {
  const passportAt8 = normalizePassportPayload({
    customer_id: 'cust-1',
    member_code: 'DG-2026-0008',
    full_name: 'Meera Nair',
    total_valid_stamps: 8,
    card_stamps: 8,
    max_stamps: 9,
    overall_percent: 89,
    next_milestone: 9,
    stamps_to_next_milestone: 1,
    stamps: [],
    milestones: [
      {
        reward_id: 'r3',
        milestone_stamps: 3,
        tier_code: 'GIFT',
        title: '3 Purchases — GIFT',
        description: 'Care gift',
        stock_quantity: 5,
        customer_reward_id: 'cr3',
        voucher_code: 'DG-GIFT-03-AAA111',
        reward_status: 'redeemed',
        redeemed_at: '2026-12-01T10:00:00Z',
        is_unlocked: true,
        is_redeemed: true,
        is_available_to_claim: false,
        stamps_remaining: 0,
      },
      {
        reward_id: 'r6',
        milestone_stamps: 6,
        tier_code: 'SUPER GIFT',
        title: '6 Purchases — SUPER GIFT',
        description: 'Hamper',
        stock_quantity: 5,
        customer_reward_id: 'cr6',
        voucher_code: 'DG-SUPER-06-BBB222',
        reward_status: 'unlocked',
        is_unlocked: true,
        is_redeemed: false,
        is_available_to_claim: true,
        stamps_remaining: 0,
      },
      {
        reward_id: 'r9',
        milestone_stamps: 9,
        tier_code: 'PREMIUM GIFT',
        title: '9 Purchases — PREMIUM GIFT',
        description: 'Flagship',
        stock_quantity: 5,
        customer_reward_id: null,
        voucher_code: null,
        reward_status: 'locked',
        is_unlocked: false,
        is_redeemed: false,
        is_available_to_claim: false,
        stamps_remaining: 1,
      },
    ],
    purchases: [],
    redemptions: [],
  })

  // Stamps never deducted after milestone 3 redemption
  assert.equal(passportAt8.totalValidStamps, 8)
  assert.equal(passportAt8.milestones[0].availabilityLabel, 'Redeemed')
  assert.equal(passportAt8.milestones[1].availabilityLabel, 'Ready to Claim')
  assert.equal(passportAt8.milestones[2].availabilityLabel, 'Locked (1 left)')
})

test('concurrent duplicate verification requests settle cleanly with exactly one success and mapped duplicate error', async () => {
  const seenBills = new Set()
  const mockSupabase = {
    async rpc(_fn, params) {
      await new Promise((r) => setTimeout(r, 10))
      const billKey = params.p_bill_number.trim().toUpperCase()
      if (seenBills.has(billKey)) {
        return {
          data: null,
          error: {
            code: '23505',
            message: `Bill number "${billKey}" has already been recorded.`,
          },
        }
      }
      seenBills.add(billKey)
      return {
        data: {
          purchase_id: 'p-1',
          bill_number: billKey,
          stamp_issued: true,
          active_stamps: 3,
        },
        error: null,
      }
    },
  }

  const req = {
    supabaseClient: mockSupabase,
    customerId: 'cust-1',
    billNumber: 'DG-CONC-100',
    billDate: '2026-12-08',
    paymentMethod: 'upi',
    items: [{ productId: 'prod-1', quantity: 1 }],
    discountAmount: 0,
  }

  const results = await Promise.allSettled([
    verifyAndRecordPurchase(req),
    verifyAndRecordPurchase(req),
  ])

  const fulfilled = results.filter((r) => r.status === 'fulfilled')
  const rejected = results.filter((r) => r.status === 'rejected')

  assert.equal(fulfilled.length, 1)
  assert.equal(rejected.length, 1)
  assert.match(rejected[0].reason.message, /already been recorded/i)
})
