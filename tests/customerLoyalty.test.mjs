import test from 'node:test'
import assert from 'node:assert/strict'

import {
  fetchMyLoyaltyPassport,
  normalizePassportPayload,
  subscribeToMyLoyaltyUpdates,
} from '../src/services/customerLoyaltyService.js'

test('normalizePassportPayload relies on server counts and maps bill references to slots', () => {
  const payload = normalizePassportPayload({
    customer_id: 'cust-1',
    member_code: 'DG-2026-0001',
    full_name: 'Aarav Mehta',
    total_valid_stamps: 4,
    card_stamps: 4,
    max_stamps: 9,
    overall_percent: 44,
    next_milestone: 6,
    stamps_to_next_milestone: 2,
    stamps: [
      {
        id: 'stp-void',
        stamp_position: null,
        purchase_id: 'pur-0',
        bill_number: 'DG-1000',
        purchase_date: '2026-12-01T10:00:00Z',
        total_amount: 1500,
        status: 'voided',
      },
      {
        id: 'stp-1',
        stamp_position: 1,
        purchase_id: 'pur-1',
        bill_number: 'DG-1001',
        purchase_date: '2026-12-05T10:00:00Z',
        total_amount: 6500,
        status: 'active',
      },
    ],
    milestones: [
      {
        reward_id: 'r3',
        milestone_stamps: 3,
        tier_code: 'GIFT',
        title: '3 Purchases — GIFT',
        description: 'Alteration & accessory gift',
        is_reward_active: true,
        stock_quantity: 10,
        customer_reward_id: 'cr-3',
        voucher_code: 'DGGIFT-123456',
        reward_status: 'unlocked',
        is_unlocked: true,
        is_redeemed: false,
        is_available_to_claim: true,
        stamps_remaining: 0,
      },
      {
        reward_id: 'r6',
        milestone_stamps: 6,
        tier_code: 'SUPER GIFT',
        title: '6 Purchases — SUPER GIFT',
        description: 'Festive hamper',
        is_reward_active: true,
        stock_quantity: 10,
        customer_reward_id: null,
        voucher_code: null,
        reward_status: 'locked',
        is_unlocked: false,
        is_redeemed: false,
        is_available_to_claim: false,
        stamps_remaining: 2,
      },
    ],
    purchases: [],
    redemptions: [],
  })

  // Must preserve server authoritative balance even if raw array length differs
  assert.equal(payload.totalValidStamps, 4)
  assert.equal(payload.cardStamps, 4)
  assert.equal(payload.nextMilestone, 6)
  assert.equal(payload.stampsToNextMilestone, 2)

  // Slot 1 maps active stamp #1 with bill reference & formatted date
  assert.equal(payload.slots[0].isEarned, true)
  assert.equal(payload.slots[0].billNumber, 'DG-1001')
  assert.ok(payload.slots[0].purchaseShortDate.length > 0)
  assert.equal(payload.slots[1].isEarned, false)

  // Milestone availability
  assert.equal(payload.milestones[0].availabilityLabel, 'Ready to Claim')
  assert.equal(payload.milestones[0].voucherCode, 'DGGIFT-123456')
  assert.equal(payload.milestones[1].availabilityLabel, 'Locked (2 left)')
  assert.equal(payload.milestones[1].voucherCode, null)
})

test('fetchMyLoyaltyPassport calls get_my_loyalty_passport RPC and surfaces errors cleanly', async () => {
  const rpcCalls = []
  const mockSupabase = {
    async rpc(fnName) {
      rpcCalls.push(fnName)
      return {
        data: {
          customer_id: 'cust-a',
          member_code: 'DG-2026-0002',
          full_name: 'Rohan',
          total_valid_stamps: 0,
          card_stamps: 0,
          max_stamps: 9,
          overall_percent: 0,
          next_milestone: 3,
          stamps_to_next_milestone: 3,
          stamps: [],
          milestones: [],
          purchases: [],
          redemptions: [],
        },
        error: null,
      }
    },
  }

  const passport = await fetchMyLoyaltyPassport({ supabaseClient: mockSupabase })
  assert.deepEqual(rpcCalls, ['get_my_loyalty_passport'])
  assert.equal(passport.totalValidStamps, 0)
  assert.equal(passport.slots.length, 9)

  const failingSupabase = {
    async rpc() {
      return { data: null, error: { message: 'Authentication required to load Gift Club Passport.' } }
    },
  }

  await assert.rejects(
    () => fetchMyLoyaltyPassport({ supabaseClient: failingSupabase }),
    /Authentication required/
  )
})

test('subscribeToMyLoyaltyUpdates filters realtime events to the authenticated customer', () => {
  const listeners = []
  let removed = false
  const channelMock = {
    on(_type, filterObj) {
      listeners.push(filterObj)
      return this
    },
    subscribe() {
      return this
    },
  }
  const mockSupabase = {
    channel(name) {
      assert.equal(name, 'customer-passport-cust-99')
      return channelMock
    },
    removeChannel() {
      removed = true
    },
  }

  const cleanup = subscribeToMyLoyaltyUpdates({
    supabaseClient: mockSupabase,
    customerId: 'cust-99',
    onUpdate: () => {},
  })

  assert.equal(listeners.length, 3)
  assert.deepEqual(
    listeners.map((l) => [l.table, l.filter]),
    [
      ['stamps', 'customer_id=eq.cust-99'],
      ['customer_rewards', 'customer_id=eq.cust-99'],
      ['redemptions', 'customer_id=eq.cust-99'],
    ]
  )

  cleanup()
  assert.equal(removed, true)
})
