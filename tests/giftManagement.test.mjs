import test from 'node:test'
import assert from 'node:assert/strict'

import {
  GIFT_IMAGE_MAX_BYTES,
  getGiftAvailability,
  parseNonNegativeInventory,
  validateGiftForm,
  validateGiftImageFile,
} from '../src/utils/giftValidation.js'
import {
  createGift,
  deleteGift,
  mapGiftManagementError,
  uploadGiftImage,
} from '../src/services/giftService.js'

test('validateGiftImageFile enforces allowed image MIME types, extensions, and 2 MB limit', () => {
  assert.equal(
    validateGiftImageFile({ name: 'gift.jpg', type: 'image/jpeg', size: 1024 }).valid,
    true
  )
  assert.equal(
    validateGiftImageFile({ name: 'gift.png', type: 'image/png', size: 500000 }).valid,
    true
  )
  assert.equal(
    validateGiftImageFile({ name: 'gift.webp', type: 'image/webp', size: GIFT_IMAGE_MAX_BYTES }).valid,
    true
  )

  // Invalid format / extension mismatch
  assert.equal(
    validateGiftImageFile({ name: 'script.svg', type: 'image/svg+xml', size: 1024 }).valid,
    false
  )
  assert.equal(
    validateGiftImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 1024 }).valid,
    false
  )
  assert.equal(
    validateGiftImageFile({ name: 'fake.exe', type: 'image/png', size: 1024 }).valid,
    false
  )

  // Empty & oversized
  assert.equal(
    validateGiftImageFile({ name: 'empty.png', type: 'image/png', size: 0 }).valid,
    false
  )
  assert.equal(
    validateGiftImageFile({
      name: 'huge.jpg',
      type: 'image/jpeg',
      size: GIFT_IMAGE_MAX_BYTES + 1,
    }).valid,
    false
  )
})

test('validateGiftForm enforces 3/6/9 milestones, non-negative stock, and active milestone conflicts', () => {
  assert.deepEqual(parseNonNegativeInventory('0'), { valid: true, value: 0 })
  assert.deepEqual(parseNonNegativeInventory('25'), { valid: true, value: 25 })
  assert.equal(parseNonNegativeInventory('-1').valid, false)
  assert.equal(parseNonNegativeInventory('2.5').valid, false)

  const existing = [
    { id: 'r3', milestoneStamps: 3, title: '3 Purchases — GIFT', isActive: true },
  ]

  const conflict = validateGiftForm({
    title: 'Another 3 Gift',
    description: 'Silk scarf',
    milestoneStamps: '3',
    voucherPrefix: 'DG-NEW-03',
    stockQuantity: '10',
    isActive: true,
    editingGiftId: null,
    existingGifts: existing,
  })
  assert.equal(conflict.isValid, false)
  assert.match(conflict.errors.milestoneStamps, /already set/i)

  const badMilestone = validateGiftForm({
    title: 'Bad Milestone',
    description: 'Silk scarf',
    milestoneStamps: '5',
    voucherPrefix: 'DG-05',
    stockQuantity: '10',
    isActive: false,
    existingGifts: existing,
  })
  assert.equal(badMilestone.isValid, false)
  assert.match(badMilestone.errors.milestoneStamps, /3, 6, or 9/)

  const validEdit = validateGiftForm({
    title: 'Updated Gift',
    description: 'Updated description',
    milestoneStamps: '3',
    voucherPrefix: 'dg-gift-03',
    stockQuantity: '12',
    isActive: true,
    editingGiftId: 'r3',
    existingGifts: existing,
  })
  assert.equal(validEdit.isValid, true)
  assert.equal(validEdit.normalized.voucherPrefix, 'DG-GIFT-03')
  assert.equal(validEdit.normalized.tierCode, 'GIFT')
})

test('getGiftAvailability computes inventory availability labels accurately', () => {
  assert.equal(getGiftAvailability({ isActive: false, stockQuantity: 50 }), 'Inactive')
  assert.equal(getGiftAvailability({ isActive: true, stockQuantity: 0 }), 'Out of Stock')
  assert.equal(getGiftAvailability({ isActive: true, stockQuantity: 3 }), 'Low Stock')
  assert.equal(getGiftAvailability({ isActive: true, stockQuantity: 10 }), 'In Stock')
})

test('uploadGiftImage uploads validated file to gift-images bucket and returns publicUrl', async () => {
  const calls = []
  const mockSupabase = {
    storage: {
      from(bucket) {
        assert.equal(bucket, 'gift-images')
        return {
          async upload(path, file, opts) {
            calls.push({ path, type: opts.contentType, size: file.size })
            return { data: { path }, error: null }
          },
          getPublicUrl(path) {
            return { data: { publicUrl: `https://cdn.example/${path}` } }
          },
        }
      },
    },
  }

  const res = await uploadGiftImage({
    supabaseClient: mockSupabase,
    file: { name: 'hamper.webp', type: 'image/webp', size: 4096 },
  })

  assert.equal(calls.length, 1)
  assert.match(res.imagePath, /^gifts\/.*\.webp$/)
  assert.match(res.imageUrl, /^https:\/\/cdn\.example\/gifts\//)

  await assert.rejects(
    () =>
      uploadGiftImage({
        supabaseClient: mockSupabase,
        file: { name: 'bad.svg', type: 'image/svg+xml', size: 100 },
      }),
    /Unsupported image format/
  )
})

test('createGift prevents negative inventory and mapGiftManagementError handles linked deletes', async () => {
  await assert.rejects(
    () =>
      createGift({
        supabaseClient: {},
        title: 'Bad',
        description: 'Desc',
        milestoneStamps: 3,
        voucherPrefix: 'DG-BAD',
        stockQuantity: -1,
      }),
    /0 or greater/
  )

  const linkedDeleteErr = mapGiftManagementError({
    code: '23503',
    message:
      'Cannot delete gift "3 Purchases — GIFT": it is already linked to customer reward records.',
  })
  assert.match(linkedDeleteErr.message, /already linked to customer reward records/i)

  const mockDeleteFail = {
    from() {
      return {
        delete() {
          return {
            async eq() {
              return { error: { code: '23503', message: 'Cannot delete gift: linked' } }
            },
          }
        },
      }
    },
  }

  await assert.rejects(
    () => deleteGift({ supabaseClient: mockDeleteFail, giftId: 'r3' }),
    /Cannot delete gift/
  )
})
