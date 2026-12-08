import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizePassportPayload,
  requestRewardRedemption,
  mapRedemptionRequestError,
} from '../src/services/customerLoyaltyService.js'
import {
  approvePendingRedemption,
  fetchRedemptionRequests,
  normalizeRedemptionRow,
} from '../src/services/redemptionService.js'

test('normalizePassportPayload maps pending_redemption, reserved stock, and redemption lifecycle', () => {
  const passport = normalizePassportPayload({
    customer_id: 'cust-1',
    member_code: 'DG-001',
    full_name: 'Aarav Kapoor',
    total_valid_stamps: 6,
    card_stamps: 6,
    max_stamps: 9,
    overall_percent: 67,
    next_milestone: 9,
    stamps_to_next_milestone: 3,
    stamps: [],
    milestones: [
      {
        reward_id: 'rew-3',
        milestone_stamps: 3,
        tier_code: 'GIFT',
        title: 'Silk Pocket Square',
        description: 'Pure silk pocket square',
        image_url: 'https://example.com/pocket.jpg',
        is_reward_active: true,
        stock_quantity: 5,
        pending_requests_count: 1,
        customer_reward_id: 'cr-3',
        redemption_id: 'red-3',
        redemption_status: 'pending',
        requested_at: '2026-12-08T10:00:00Z',
        voucher_code: 'DG3-ABC123',
        reward_status: 'pending_redemption',
        unlocked_at: '2026-12-01T10:00:00Z',
        redeemed_at: null,
        is_unlocked: true,
        is_pending: true,
        is_redeemed: false,
        is_available_to_claim: false,
        stamps_remaining: 0,
      },
      {
        reward_id: 'rew-6',
        milestone_stamps: 6,
        tier_code: 'SUPER GIFT',
        title: 'Royal Brooch',
        description: 'Handcrafted brooch',
        image_url: '',
        is_reward_active: true,
        stock_quantity: 1,
        pending_requests_count: 1,
        customer_reward_id: 'cr-6',
        voucher_code: 'DG6-XYZ789',
        reward_status: 'unlocked',
        unlocked_at: '2026-12-05T10:00:00Z',
        is_unlocked: true,
        is_pending: false,
        is_redeemed: false,
        is_available_to_claim: true,
        stamps_remaining: 0,
      },
      {
        reward_id: 'rew-9',
        milestone_stamps: 9,
        tier_code: 'PREMIUM GIFT',
        title: 'Heritage Stole',
        description: 'Handloom stole',
        is_reward_active: true,
        stock_quantity: 4,
        pending_requests_count: 0,
        reward_status: 'locked',
        is_unlocked: false,
        is_pending: false,
        is_redeemed: false,
        is_available_to_claim: false,
        stamps_remaining: 3,
      },
    ],
    purchases: [],
    redemptions: [
      {
        id: 'red-3',
        customer_reward_id: 'cr-3',
        reward_title: 'Silk Pocket Square',
        tier_code: 'GIFT',
        milestone_stamps: 3,
        voucher_code: 'DG3-ABC123',
        status: 'pending',
        requested_at: '2026-12-08T10:00:00Z',
        redeemed_at: null,
        notes: 'Pickup on Sunday',
      },
    ],
  })

  assert.equal(passport.milestones[0].isPending, true)
  assert.equal(passport.milestones[0].isRedeemed, false)
  assert.equal(passport.milestones[0].availabilityLabel, 'Pending Pickup')
  assert.equal(passport.milestones[0].isAvailableToClaim, false)

  // Tier 6 has stock_quantity 1 and pending_requests_count 1 -> 0 availableStock -> blocked in UI even if stale flag
  assert.equal(passport.milestones[1].availableStock, 0)
  assert.equal(passport.milestones[1].isAvailableToClaim, false)
  assert.equal(passport.milestones[1].availabilityLabel, 'Out of Stock')

  assert.equal(passport.milestones[2].isUnlocked, false)
  assert.equal(passport.milestones[2].stampsRemaining, 3)

  assert.equal(passport.redemptions[0].status, 'Pending Pickup')
  assert.equal(passport.redemptions[0].rawStatus, 'pending')
  assert.equal(passport.redemptions[0].notes, 'Pickup on Sunday')
})

test('requestRewardRedemption invokes RPC and preserves pending status without redeeming', async () => {
  let capturedRpcName = ''
  let capturedArgs = null

  const fakeClient = {
    rpc: async (name, args) => {
      capturedRpcName = name
      capturedArgs = args
      return {
        data: {
          redemption_id: 'red-99',
          customer_reward_id: 'cr-3',
          reward_id: 'rew-3',
          reward_title: 'Silk Pocket Square',
          milestone_stamps: 3,
          voucher_code: 'DG3-ABC123',
          redemption_status: 'pending',
          customer_reward_status: 'pending_redemption',
          requested_at: '2026-12-08T12:00:00Z',
        },
        error: null,
      }
    },
  }

  const result = await requestRewardRedemption({
    supabaseClient: fakeClient,
    customerRewardId: 'cr-3',
    notes: '  Saturday afternoon  ',
  })

  assert.equal(capturedRpcName, 'request_reward_redemption')
  assert.deepEqual(capturedArgs, {
    p_customer_reward_id: 'cr-3',
    p_notes: 'Saturday afternoon',
  })
  assert.equal(result.redemptionStatus, 'pending')
  assert.equal(result.customerRewardStatus, 'pending_redemption')
  assert.equal(result.voucherCode, 'DG3-ABC123')
})

test('requestRewardRedemption rejects missing id and maps duplicate/unavailable server errors', async () => {
  await assert.rejects(
    () => requestRewardRedemption({ supabaseClient: {}, customerRewardId: '' }),
    /Please choose an unlocked milestone gift/i
  )

  const duplicateClient = {
    rpc: async () => ({
      data: null,
      error: {
        code: '23505',
        message: 'A pending redemption request already exists for this milestone.',
      },
    }),
  }

  await assert.rejects(
    () =>
      requestRewardRedemption({
        supabaseClient: duplicateClient,
        customerRewardId: 'cr-3',
      }),
    /already exists for this milestone/i
  )

  assert.match(
    mapRedemptionRequestError({
      message: 'Selected gift "Silk Pocket Square" is currently out of stock.',
    }),
    /out of stock/i
  )
})

test('redemptionService normalizes admin rows and approves pending handovers via RPC', async () => {
  const row = normalizeRedemptionRow({
    id: 'red-1',
    customer_reward_id: 'cr-1',
    status: 'pending',
    requested_at: '2026-12-08T09:00:00Z',
    redeemed_at: null,
    reward_title_snapshot: 'Royal Brooch',
    milestone_stamps_snapshot: 6,
    customer: {
      full_name: 'Rohan Malhotra',
      member_code: 'DG-102',
      mobile_number: '9876543210',
    },
    customer_reward: {
      voucher_code: 'DG6-9911AA',
    },
  })

  assert.equal(row.status, 'Pending Pickup')
  assert.equal(row.voucherCode, 'DG6-9911AA')
  assert.equal(row.stampsUsed, 6)
  assert.equal(row.customerPhone, '9876543210')

  let capturedSelectCols = ''
  const listClient = {
    from: () => ({
      select: (cols) => {
        capturedSelectCols = cols
        return {
          order: async () => ({
            data: [
              {
                id: 'red-1',
                customer_reward_id: 'cr-1',
                status: 'cancelled',
                requested_at: '2026-12-08T09:00:00Z',
                reward_title_snapshot: 'Royal Brooch',
                milestone_stamps_snapshot: 6,
                customer: { full_name: 'Rohan', member_code: 'DG-102' },
                customer_reward: { voucher_code: 'DG6-9911AA' },
              },
            ],
            error: null,
          }),
        }
      },
    }),
  }

  const rows = await fetchRedemptionRequests({ supabaseClient: listClient })
  assert.equal(rows[0].status, 'Cancelled')
  assert.match(capturedSelectCols, /mobile_number/)
  assert.doesNotMatch(capturedSelectCols, /\bphone\b/)

  let approvedArgs = null
  const approveClient = {
    rpc: async (name, args) => {
      assert.equal(name, 'redeem_customer_reward')
      approvedArgs = args
      return { data: { id: 'red-1', status: 'redeemed' }, error: null }
    },
  }

  const approved = await approvePendingRedemption({
    supabaseClient: approveClient,
    customerRewardId: 'cr-1',
    notes: 'Handed over at desk',
  })

  assert.deepEqual(approvedArgs, {
    p_customer_reward_id: 'cr-1',
    p_notes: 'Handed over at desk',
  })
  assert.equal(approved.status, 'redeemed')
})
