import test from 'node:test'
import assert from 'node:assert/strict'

import {
  getProductAvailability,
  validateProductForm,
  validateProductImageFile,
} from '../src/utils/productValidation.js'
import {
  createProduct,
  deleteProduct,
  fetchProductsWithStats,
  mapProductManagementError,
  setProductActiveStatus,
  updateProduct,
  uploadProductImage,
} from '../src/services/productService.js'

test('validateProductForm validates SKU uniqueness, pricing rules, and non-negative stock', () => {
  const existing = [
    { id: 'p-1', sku: 'DG-SHW-008', name: 'Wedding Sherwani', isActive: true },
  ]

  const duplicateSku = validateProductForm({
    sku: 'dg-shw-008',
    name: 'Another Sherwani',
    category: 'Groom Wear',
    price: '12000',
    stockQuantity: '5',
    existingProducts: existing,
  })
  assert.equal(duplicateSku.isValid, false)
  assert.match(duplicateSku.errors.sku, /already assigned/i)

  const invalidOriginalPrice = validateProductForm({
    sku: 'DG-KUR-099',
    name: 'Ivory Silk Kurta',
    category: 'Menswear',
    price: '5000',
    originalPrice: '4500',
    stockQuantity: '10',
    existingProducts: existing,
  })
  assert.equal(invalidOriginalPrice.isValid, false)
  assert.match(invalidOriginalPrice.errors.originalPrice, /greater than or equal/i)

  const negativeStock = validateProductForm({
    sku: 'DG-KUR-099',
    name: 'Ivory Silk Kurta',
    category: 'Menswear',
    price: '5000',
    stockQuantity: '-2',
    existingProducts: existing,
  })
  assert.equal(negativeStock.isValid, false)

  const validCreate = validateProductForm({
    sku: '  dg-kur-099 ',
    name: ' Ivory Silk Kurta ',
    category: 'Menswear',
    description: 'Handwoven wedding kurta',
    price: '5000',
    originalPrice: '6500',
    stockQuantity: '8',
    isActive: true,
    existingProducts: existing,
  })
  assert.equal(validCreate.isValid, true)
  assert.deepEqual(validCreate.normalized, {
    sku: 'DG-KUR-099',
    name: 'Ivory Silk Kurta',
    category: 'Menswear',
    description: 'Handwoven wedding kurta',
    price: 5000,
    originalPrice: 6500,
    stockQuantity: 8,
    isActive: true,
  })

  const validEditSelf = validateProductForm({
    sku: 'DG-SHW-008',
    name: 'Updated Sherwani',
    category: 'Groom Wear',
    price: '24500',
    originalPrice: '',
    stockQuantity: '0',
    isActive: false,
    editingProductId: 'p-1',
    existingProducts: existing,
  })
  assert.equal(validEditSelf.isValid, true)
  assert.equal(validEditSelf.normalized.originalPrice, null)
  assert.equal(getProductAvailability({ isActive: false, stockQuantity: 10 }), 'Inactive')
})

test('uploadProductImage validates files and uploads to product-images bucket', async () => {
  assert.equal(
    validateProductImageFile({ name: 'bad.svg', type: 'image/svg+xml', size: 512 }).valid,
    false
  )

  const uploads = []
  const mockClient = {
    storage: {
      from(bucket) {
        assert.equal(bucket, 'product-images')
        return {
          async upload(path, file, opts) {
            uploads.push({ path, type: opts.contentType, size: file.size })
            return { data: { path }, error: null }
          },
          getPublicUrl(path) {
            return { data: { publicUrl: `https://cdn.example/${path}` } }
          },
        }
      },
    },
  }

  const uploaded = await uploadProductImage({
    supabaseClient: mockClient,
    file: { name: 'sherwani.jpg', type: 'image/jpeg', size: 12000 },
  })
  assert.equal(uploads.length, 1)
  assert.match(uploads[0].path, /^products\/.+\.jpg$/)
  assert.equal(uploaded.imageUrl, `https://cdn.example/${uploads[0].path}`)
})

test('fetchProductsWithStats shapes usage stats, availability, and formatted pricing', async () => {
  const mockClient = {
    from(table) {
      if (table === 'products') {
        return {
          select() {
            return {
              order() {
                return {
                  order: async () => ({
                    data: [
                      {
                        id: 'prod-1',
                        sku: 'DG-SHW-008',
                        name: 'Navy Sherwani',
                        category: 'Groom Wear',
                        description: 'Zari embroidery',
                        price: '24500.00',
                        original_price: '28000.00',
                        stock_quantity: 4,
                        is_active: true,
                        image_url: 'https://cdn.example/products/a.jpg',
                        image_path: 'products/a.jpg',
                        created_at: '2026-12-06T00:00:00Z',
                        updated_at: '2026-12-06T00:00:00Z',
                      },
                    ],
                    error: null,
                  }),
                }
              },
            }
          },
        }
      }

      if (table === 'purchase_items') {
        return {
          select: async () => ({
            data: [{ id: 'pi-1', product_id: 'prod-1', quantity: 2 }],
            error: null,
          }),
        }
      }

      throw new Error(`Unexpected table: ${table}`)
    },
  }

  const rows = await fetchProductsWithStats({ supabaseClient: mockClient })
  assert.equal(rows.length, 1)
  assert.equal(rows[0].linkedOrderCount, 1)
  assert.equal(rows[0].unitsSold, 2)
  assert.equal(rows[0].canDelete, false)
  assert.equal(rows[0].availabilityStatus, 'Low Stock')
  assert.match(rows[0].priceFormatted, /24,500\.00/)
  assert.match(rows[0].originalPriceFormatted, /28,000\.00/)
})

test('productService create, update with image cleanup, archive, delete, and error mapping behave safely', async () => {
  const removedPaths = []
  const insertedRows = []
  const updatedPayloads = []

  const mockClient = {
    from(table) {
      assert.equal(table, 'products')
      return {
        insert(payload) {
          insertedRows.push(payload)
          return {
            select() {
              return {
                single: async () => ({
                  data: { id: 'prod-new', ...payload },
                  error: null,
                }),
              }
            },
          }
        },
        update(payload) {
          updatedPayloads.push(payload)
          return {
            eq(col, id) {
              assert.equal(col, 'id')
              return {
                select() {
                  return {
                    single: async () => ({
                      data: { id, sku: 'DG-NEW-01', name: 'Kurta', category: 'Menswear', price: 3200, stock_quantity: 5, is_active: true, ...payload },
                      error: null,
                    }),
                  }
                },
              }
            },
          }
        },
        delete() {
          return {
            eq: async () => ({ error: null }),
          }
        },
      }
    },
    storage: {
      from(bucket) {
        assert.equal(bucket, 'product-images')
        return {
          async remove(paths) {
            removedPaths.push(...paths)
            return { data: [], error: null }
          },
        }
      },
    },
  }

  const created = await createProduct({
    supabaseClient: mockClient,
    sku: 'dg-new-01',
    name: 'Festive Kurta',
    category: 'Menswear',
    description: 'Silk blend',
    price: 3200,
    originalPrice: 4000,
    stockQuantity: 10,
    isActive: true,
    imageUrl: 'https://cdn.example/products/old.png',
    imagePath: 'products/old.png',
  })
  assert.equal(created.sku, 'DG-NEW-01')
  assert.equal(insertedRows[0].original_price, 4000)

  await updateProduct({
    supabaseClient: mockClient,
    productId: 'prod-new',
    sku: 'DG-NEW-01',
    name: 'Festive Kurta',
    category: 'Menswear',
    price: 3000,
    stockQuantity: 8,
    isActive: true,
    imageUrl: 'https://cdn.example/products/new.png',
    imagePath: 'products/new.png',
    previousImagePath: 'products/old.png',
  })
  assert.deepEqual(removedPaths, ['products/old.png'])

  const archived = await setProductActiveStatus({
    supabaseClient: mockClient,
    productId: 'prod-new',
    isActive: false,
  })
  assert.equal(archived.isActive, false)

  await deleteProduct({
    supabaseClient: mockClient,
    productId: 'prod-new',
    imagePath: 'products/new.png',
  })
  assert.deepEqual(removedPaths, ['products/old.png', 'products/new.png'])

  assert.match(
    mapProductManagementError({ code: '23505', message: 'uq_products_sku_normalized' }).message,
    /SKU already exists/i
  )
  assert.match(
    mapProductManagementError({ code: '23503', message: 'Cannot delete product "X"' }).message,
    /Cannot delete product/i
  )
  assert.match(
    mapProductManagementError({ code: '42501', message: 'new row violates row-level security' }).message,
    /Authorization denied/i
  )
})
