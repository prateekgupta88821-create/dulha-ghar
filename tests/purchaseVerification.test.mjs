import test from 'node:test'
import assert from 'node:assert/strict'

import {
  calculateBillPreview,
  MINIMUM_ELIGIBLE_BILL_INR,
  parseNonNegativeMoney,
  validatePurchaseVerificationForm,
} from '../src/utils/purchaseValidation.js'
import {
  mapPurchaseVerificationError,
  searchActiveCustomers,
  verifyAndRecordPurchase,
  reversePurchase,
} from '../src/services/purchaseVerificationService.js'

// ============================================================================
// UNIT TESTS: purchaseValidation.js
// ============================================================================

test('parseNonNegativeMoney validates non-negative monetary values cleanly', () => {
  assert.deepEqual(parseNonNegativeMoney(''), { valid: true, value: 0 })
  assert.deepEqual(parseNonNegativeMoney('1250.5'), { valid: true, value: 1250.5 })
  assert.deepEqual(parseNonNegativeMoney(2500), { valid: true, value: 2500 })

  assert.equal(parseNonNegativeMoney('-10').valid, false)
  assert.equal(parseNonNegativeMoney('10.123').valid, false)
  assert.equal(parseNonNegativeMoney('abc').valid, false)
})

test('calculateBillPreview computes subtotal, discount, net total, and eligibility flag', () => {
  const result = calculateBillPreview({
    items: [
      { quantity: 2, unitPrice: '650' },
      { quantity: 1, unitPrice: '200' },
    ],
    discountAmount: '250',
  })

  assert.equal(result.subtotal, 1500)
  assert.equal(result.discount, 250)
  assert.equal(result.finalAmount, 1250)
  assert.equal(result.isDiscountValid, true)
  assert.equal(result.meetsMinimumBill, true)
  assert.equal(result.hasInvalidLine, false)

  const belowMin = calculateBillPreview({
    items: [{ quantity: 1, unitPrice: '1200' }],
    discountAmount: '250',
  })
  assert.equal(belowMin.finalAmount, 950)
  assert.equal(belowMin.meetsMinimumBill, false)
})

test('validatePurchaseVerificationForm enforces all showroom input validation rules', () => {
  const today = new Date().toISOString().slice(0, 10)

  const valid = validatePurchaseVerificationForm({
    customerId: '11111111-1111-4111-8111-111111111111',
    customerIsActive: true,
    billNumber: 'DG-8901',
    billDate: today,
    paymentMethod: 'upi',
    items: [
      {
        productId: '22222222-2222-4222-8222-222222222222',
        quantity: 1,
        unitPrice: '1450',
      },
    ],
    discountAmount: '450',
  })
  assert.equal(valid.isValid, true)
  assert.equal(valid.preview.finalAmount, MINIMUM_ELIGIBLE_BILL_INR)

  // Inactive customer
  const inactiveCust = validatePurchaseVerificationForm({
    customerId: '11111111-1111-4111-8111-111111111111',
    customerIsActive: false,
    billNumber: 'DG-8901',
    billDate: today,
    paymentMethod: 'upi',
    items: [{ productId: 'p1', quantity: 1, unitPrice: '1500' }],
    discountAmount: '0',
  })
  assert.equal(inactiveCust.isValid, false)
  assert.match(inactiveCust.errors.customerId, /inactive/i)

  // Zero quantity
  const badQty = validatePurchaseVerificationForm({
    customerId: '11111111-1111-4111-8111-111111111111',
    customerIsActive: true,
    billNumber: 'DG-8901',
    billDate: today,
    paymentMethod: 'cash',
    items: [{ productId: 'p1', quantity: 0, unitPrice: '1500' }],
    discountAmount: '0',
  })
  assert.equal(badQty.isValid, false)
  assert.match(badQty.errors.items, /positive whole number/i)

  // Negative unit price
  const negPrice = validatePurchaseVerificationForm({
    customerId: '11111111-1111-4111-8111-111111111111',
    customerIsActive: true,
    billNumber: 'DG-8901',
    billDate: today,
    paymentMethod: 'cash',
    items: [{ productId: 'p1', quantity: 1, unitPrice: '-100' }],
    discountAmount: '0',
  })
  assert.equal(negPrice.isValid, false)
  assert.match(negPrice.errors.items, /non-negative/i)

  // Sub-1000 bill total
  const subMin = validatePurchaseVerificationForm({
    customerId: '11111111-1111-4111-8111-111111111111',
    customerIsActive: true,
    billNumber: 'DG-8901',
    billDate: today,
    paymentMethod: 'cash',
    items: [{ productId: 'p1', quantity: 1, unitPrice: '650' }],
    discountAmount: '0',
  })
  assert.equal(subMin.isValid, false)
  assert.match(subMin.errors.finalAmount, /1,000/)

  // Future bill date
  const futureDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)
  const badDate = validatePurchaseVerificationForm({
    customerId: '11111111-1111-4111-8111-111111111111',
    customerIsActive: true,
    billNumber: 'DG-8901',
    billDate: futureDate,
    paymentMethod: 'upi',
    items: [{ productId: 'p1', quantity: 1, unitPrice: '2000' }],
    discountAmount: '0',
  })
  assert.equal(badDate.isValid, false)
  assert.match(badDate.errors.billDate, /future/i)
})

// ============================================================================
// INTEGRATION TESTS: purchaseVerificationService.js (mocked Supabase RPC/query)
// ============================================================================

test('verifyAndRecordPurchase delegates atomically to RPC and never inserts stamps directly', async () => {
  const fromCalls = []
  const rpcCalls = []

  const mockSupabase = {
    from(table) {
      fromCalls.push(table)
      throw new Error(`Direct .from('${table}') write must not occur`)
    },
    async rpc(fnName, params) {
      rpcCalls.push({ fnName, params })
      return {
        data: {
          purchase_id: 'pur-1',
          bill_number: 'DG-9901',
          final_amount: 6500,
          stamp_issued: true,
          stamp_id: 'stp-1',
          active_stamps: 3,
          unlocked_rewards: [{ milestone_stamps: 3, voucher_code: 'DGGIFT-ABC123' }],
        },
        error: null,
      }
    },
  }

  const response = await verifyAndRecordPurchase({
    supabaseClient: mockSupabase,
    customerId: 'cust-1',
    billNumber: ' dg-9901 ',
    billDate: '2026-12-06',
    paymentMethod: 'UPI',
    items: [{ productId: 'prod-1', quantity: 1, unitPrice: '6500' }],
    discountAmount: '0',
    clientFinalAmount: 6500,
    notes: 'Counter handover',
  })

  assert.equal(fromCalls.length, 0)
  assert.equal(rpcCalls.length, 1)
  assert.equal(rpcCalls[0].fnName, 'verify_and_record_purchase')
  assert.equal(rpcCalls[0].params.p_bill_number, 'dg-9901')
  assert.equal(rpcCalls[0].params.p_payment_method, 'upi')
  assert.equal(response.stamp_issued, true)
  assert.equal(response.active_stamps, 3)
})

test('mapPurchaseVerificationError translates duplicate bill, duplicate stamp, and auth errors', () => {
  assert.match(
    mapPurchaseVerificationError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "uq_purchases_bill_number_normalized"',
    }).message,
    /duplicate bill numbers are not permitted/i
  )

  assert.match(
    mapPurchaseVerificationError({
      code: '23505',
      message: 'duplicate key value violates unique constraint "stamps_purchase_id_key"',
    }).message,
    /already received its single/i
  )

  assert.match(
    mapPurchaseVerificationError({
      code: '42501',
      message: 'Only authenticated active staff or owner accounts may verify purchases.',
    }).message,
    /authorization failed/i
  )
})

test('searchActiveCustomers filters by active customers and sanitizes wildcard chars', async () => {
  const filters = []
  const queryChain = {
    select() {
      return this
    },
    eq(col, val) {
      filters.push(['eq', col, val])
      return this
    },
    order() {
      return this
    },
    limit() {
      return this
    },
    or(expr) {
      filters.push(['or', expr])
      return this
    },
    then(resolve) {
      return resolve({
        data: [{ id: 'c1', member_code: 'DG-2026-0001', full_name: 'Aarav', is_active: true }],
        error: null,
      })
    },
  }

  const mockSupabase = {
    from(table) {
      assert.equal(table, 'profiles')
      return queryChain
    },
  }

  const customers = await searchActiveCustomers({
    supabaseClient: mockSupabase,
    query: 'DG-2026,%(test)',
  })

  assert.equal(customers.length, 1)
  assert.deepEqual(filters[0], ['eq', 'role', 'customer'])
  assert.deepEqual(filters[1], ['eq', 'is_active', true])
  assert.equal(filters[2][0], 'or')
  assert.doesNotMatch(filters[2][1], /DG-2026,/)
})

test('reversePurchase invokes server reverse_purchase RPC cleanly', async () => {
  const calls = []
  const mockSupabase = {
    async rpc(fnName, params) {
      calls.push({ fnName, params })
      return { data: { id: params.p_purchase_id, status: params.p_new_status }, error: null }
    },
  }

  const res = await reversePurchase({
    supabaseClient: mockSupabase,
    purchaseId: 'pur-1',
    newStatus: 'refunded',
    reason: 'Returned item',
  })

  assert.equal(calls[0].fnName, 'reverse_purchase')
  assert.equal(calls[0].params.p_new_status, 'refunded')
  assert.equal(res.status, 'refunded')
})
