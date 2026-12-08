import test from 'node:test'
import assert from 'node:assert/strict'
import {
  assertNonSecretQrPayload,
  cancelPendingRedemption,
  confirmRedemptionByQr,
  getOrIssueCustomerIdQr,
  lookupCustomerByQr,
  parseQrPayload,
  regenerateRedemptionQr,
  validateRedemptionQr,
} from '../src/services/qrService.js'

test('assertNonSecretQrPayload rejects emails, JWT access tokens, and malformed payloads', () => {
  assert.throws(
    () => assertNonSecretQrPayload('STYLESTAMP:ID:user@example.com'),
    /must not contain personal data/i
  )
  assert.throws(
    () =>
      assertNonSecretQrPayload(
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMifQ.sig'
      ),
    /must not contain personal data/i
  )
  assert.throws(
    () => assertNonSecretQrPayload('Bearer secret-access-token'),
    /must not contain personal data/i
  )

  const validId = 'STYLESTAMP:ID:DGC-A1B2C3D4E5F60718293A4B5C6D7E8F90'
  assert.equal(assertNonSecretQrPayload(validId), validId)
})

test('parseQrPayload routes customer identification and redemption payloads accurately', () => {
  assert.deepEqual(parseQrPayload(''), {
    kind: 'empty',
    reference: '',
    normalizedPayload: '',
  })

  assert.deepEqual(
    parseQrPayload('stylestamp:id:dgc-1122334455667788'),
    {
      kind: 'customer_id',
      reference: 'DGC-1122334455667788',
      normalizedPayload: 'STYLESTAMP:ID:DGC-1122334455667788',
    }
  )

  assert.deepEqual(
    parseQrPayload('dgr-aabbccddeeff0011'),
    {
      kind: 'redemption',
      reference: 'DGR-AABBCCDDEEFF0011',
      normalizedPayload: 'STYLESTAMP:REDEEM:DGR-AABBCCDDEEFF0011',
    }
  )

  assert.equal(parseQrPayload('https://evil.example/claim').kind, 'invalid')
})

test('customer identification QR blocks invalid, mismatched, and unauthenticated lookups', async () => {
  const qr = await getOrIssueCustomerIdQr({
    supabaseClient: {
      rpc: async () => ({
        data: {
          token: 'DGC-0123456789ABCDEF0123456789ABCDEF',
          qr_payload: 'STYLESTAMP:ID:DGC-0123456789ABCDEF0123456789ABCDEF',
          member_code: 'DG-001',
          expires_at: '2026-12-08T17:15:00Z',
          ttl_minutes: 15,
        },
        error: null,
      }),
    },
  })
  assert.equal(qr.memberCode, 'DG-001')

  await assert.rejects(
    () => lookupCustomerByQr({ supabaseClient: {}, qrPayload: 'DGR-INVALID123' }),
    /gift redemption QR code/i
  )

  await assert.rejects(
    () => lookupCustomerByQr({ supabaseClient: {}, qrPayload: 'random-junk' }),
    /Unrecognized customer identification QR/i
  )

  const staffDeniedClient = {
    rpc: async () => ({
      data: null,
      error: {
        code: '42501',
        message: 'Only authenticated showroom staff or owners may scan customer identification QR codes.',
      },
    }),
  }

  await assert.rejects(
    () =>
      lookupCustomerByQr({
        supabaseClient: staffDeniedClient,
        qrPayload: qr.qrPayload,
      }),
    /staff or owners/i
  )
})

test('validateRedemptionQr handles invalid codes, expired codes, regenerate, and cancel flows', async () => {
  await assert.rejects(
    () =>
      validateRedemptionQr({
        supabaseClient: {},
        qrPayload: 'STYLESTAMP:ID:DGC-1122334455667788',
      }),
    /customer identification QR/i
  )

  const expiredClient = {
    rpc: async () => ({
      data: null,
      error: {
        message:
          'This redemption QR code has EXPIRED. Ask the customer to generate a fresh QR code from their dashboard.',
      },
    }),
  }

  await assert.rejects(
    () =>
      validateRedemptionQr({
        supabaseClient: expiredClient,
        qrPayload: 'STYLESTAMP:REDEEM:DGR-1122334455667788',
      }),
    /EXPIRED/i
  )

  const regenerated = await regenerateRedemptionQr({
    supabaseClient: {
      rpc: async (name, args) => {
        assert.equal(name, 'regenerate_redemption_qr')
        assert.equal(args.p_redemption_id, 'red-1')
        return {
          data: {
            redemption_id: 'red-1',
            customer_reward_id: 'cr-1',
            redemption_ref: 'DGR-FFEEDDCCBBAA99887766554433221100',
            qr_payload: 'STYLESTAMP:REDEEM:DGR-FFEEDDCCBBAA99887766554433221100',
            qr_expires_at: '2026-12-15T17:00:00Z',
          },
          error: null,
        }
      },
    },
    redemptionId: 'red-1',
  })
  assert.match(regenerated.qrPayload, /^STYLESTAMP:REDEEM:DGR-/)

  const cancelled = await cancelPendingRedemption({
    supabaseClient: {
      rpc: async (name, args) => {
        assert.equal(name, 'cancel_pending_redemption')
        assert.equal(args.p_redemption_id, 'red-1')
        assert.equal(args.p_reason, 'Changed mind')
        return {
          data: {
            redemption_id: 'red-1',
            customer_reward_id: 'cr-1',
            redemption_status: 'cancelled',
            customer_reward_status: 'unlocked',
            cancelled_at: '2026-12-08T17:05:00Z',
          },
          error: null,
        }
      },
    },
    redemptionId: 'red-1',
    reason: 'Changed mind',
  })
  assert.equal(cancelled.redemptionStatus, 'cancelled')
  assert.equal(cancelled.customerRewardStatus, 'unlocked')
})

test('simultaneous and duplicate QR redemption requests settle with exact-once completion', async () => {
  let redeemed = false
  let mutex = Promise.resolve()

  const transactionalClient = {
    rpc: async (name, args) => {
      assert.equal(name, 'confirm_redemption_by_qr')
      let release
      const prev = mutex
      mutex = new Promise((resolve) => {
        release = resolve
      })
      await prev

      try {
        await new Promise((r) => setTimeout(r, 5))
        if (redeemed) {
          return {
            data: null,
            error: {
              code: '23505',
              message:
                'This redemption QR code has ALREADY been redeemed and cannot be reused.',
            },
          }
        }
        redeemed = true
        return {
          data: {
            redemption_id: 'red-55',
            customer_reward_id: 'cr-55',
            redemption_ref: 'DGR-00112233445566778899AABBCCDDEEFF',
            voucher_code: 'DG3-FAST99',
            customer_name: 'Vikram Singh',
            customer_member_code: 'DG-055',
            gift_title: 'Silk Pocket Square',
            milestone_stamps: 3,
            status: 'redeemed',
            authorized_by: 'staff-1',
            redeemed_at: '2026-12-08T17:10:00Z',
          },
          error: null,
        }
      } finally {
        release()
      }
    },
  }

  const payload = 'STYLESTAMP:REDEEM:DGR-00112233445566778899AABBCCDDEEFF'
  const [first, second] = await Promise.allSettled([
    confirmRedemptionByQr({
      supabaseClient: transactionalClient,
      qrPayload: payload,
      notes: 'Counter 1',
    }),
    confirmRedemptionByQr({
      supabaseClient: transactionalClient,
      qrPayload: payload,
      notes: 'Counter 2',
    }),
  ])

  const fulfilled = [first, second].filter((r) => r.status === 'fulfilled')
  const rejected = [first, second].filter((r) => r.status === 'rejected')

  assert.equal(fulfilled.length, 1)
  assert.equal(rejected.length, 1)
  assert.equal(fulfilled[0].value.status, 'redeemed')
  assert.match(rejected[0].reason.message, /ALREADY been redeemed/i)
})
