import { useState } from 'react'
import { Plus } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import AdminNoticeBanner from '../../components/admin/AdminNoticeBanner'
import StatusBadge from '../../components/admin/StatusBadge'
import DataTable from '../../components/common/DataTable'
import ErrorMessage from '../../components/common/ErrorMessage'
import FormInput from '../../components/common/FormInput'
import Modal from '../../components/common/Modal'
import { ADMIN_PRODUCTS } from '../../data/adminMockData'

const INITIAL_PRODUCT_FORM = {
  sku: '',
  name: '',
  category: 'Menswear',
  price: '',
  stampsEligible: '1',
}

export default function AdminProductsPage() {
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [modalOpen, setModalOpen] = useState(false)
  const [formValues, setFormValues] = useState(INITIAL_PRODUCT_FORM)
  const [formError, setFormError] = useState('')
  const [formFeedback, setFormFeedback] = useState('')

  const categories = [
    'All',
    'Menswear',
    'Groom Wear',
    'Womenswear',
    'Kids Wear',
    'Accessories',
  ]

  const filteredProducts = ADMIN_PRODUCTS.filter((item) =>
    categoryFilter === 'All' ? true : item.category === categoryFilter
  )

  const handleOpenModal = () => {
    setFormValues(INITIAL_PRODUCT_FORM)
    setFormError('')
    setFormFeedback('')
    setModalOpen(true)
  }

  const handlePreviewSubmit = (event) => {
    event.preventDefault()
    setFormError('')
    setFormFeedback('')

    if (
      !formValues.sku.trim() ||
      !formValues.name.trim() ||
      !formValues.price.trim()
    ) {
      setFormError('Please fill in SKU, product name, and price.')
      return
    }

    setFormFeedback(
      'UI preview only: Product form validated. Connect Supabase to save showroom catalog items.'
    )
  }

  const columns = [
    {
      key: 'sku',
      header: 'SKU',
      nowrap: true,
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-[#11121B]">
          {row.sku}
        </span>
      ),
    },
    { key: 'name', header: 'Product Name' },
    { key: 'category', header: 'Category', nowrap: true },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <span className="font-semibold tabular-nums text-[#11121B]">
          {row.price}
        </span>
      ),
    },
    {
      key: 'stampsEligible',
      header: 'Stamps',
      nowrap: true,
      render: (row) => `${row.stampsEligible} stamp(s)`,
    },
    {
      key: 'stock',
      header: 'Stock',
      align: 'right',
      nowrap: true,
    },
    {
      key: 'status',
      header: 'Status',
      nowrap: true,
      render: (row) => <StatusBadge status={row.status} />,
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            Products
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Manage {BRAND_CONFIG.shopName} showroom apparel collections and
            stamp eligibility.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenModal}
          className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2.5 text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Product
        </button>
      </div>

      <AdminNoticeBanner />

      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label="Filter by category"
      >
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`rounded-full px-4 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] ${
              categoryFilter === cat
                ? 'border border-[#D4AF37] bg-[#11121B] text-[#D4AF37]'
                : 'border border-[#11121B]/15 bg-white text-[#242424] hover:bg-[#FAF8F2]'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <DataTable
        columns={columns}
        rows={filteredProducts}
        caption={`${BRAND_CONFIG.shopName} product catalog`}
      />

      <Modal
        isOpen={modalOpen}
        title={`Add ${BRAND_CONFIG.shopName} Product`}
        subtitle="Form preview — database persistence is not connected yet"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handlePreviewSubmit} noValidate className="space-y-4">
          <ErrorMessage message={formError} />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput
              id="prod-sku"
              name="sku"
              label="SKU"
              value={formValues.sku}
              onChange={(e) =>
                setFormValues({ ...formValues, sku: e.target.value })
              }
              placeholder="DG-SHW-021"
            />

            <FormInput
              id="prod-category"
              name="category"
              label="Category"
              as="select"
              value={formValues.category}
              onChange={(e) =>
                setFormValues({ ...formValues, category: e.target.value })
              }
            >
              <option value="Menswear">Menswear</option>
              <option value="Groom Wear">Groom Wear</option>
              <option value="Womenswear">Womenswear</option>
              <option value="Kids Wear">Kids Wear</option>
              <option value="Accessories">Accessories</option>
            </FormInput>
          </div>

          <FormInput
            id="prod-name"
            name="name"
            label="Product Name"
            value={formValues.name}
            onChange={(e) =>
              setFormValues({ ...formValues, name: e.target.value })
            }
            placeholder="Embroidered Ivory Silk Sherwani"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput
              id="prod-price"
              name="price"
              label="Price"
              value={formValues.price}
              onChange={(e) =>
                setFormValues({ ...formValues, price: e.target.value })
              }
              placeholder="₹18,500"
            />

            <FormInput
              id="prod-stamps"
              name="stampsEligible"
              label="Eligible Stamps"
              type="number"
              min="0"
              max="9"
              value={formValues.stampsEligible}
              onChange={(e) =>
                setFormValues({
                  ...formValues,
                  stampsEligible: e.target.value,
                })
              }
            />
          </div>

          {formFeedback && (
            <p
              role="status"
              className="rounded-xl border border-[#D4AF37]/40 bg-[#FAF8F2] px-3.5 py-2.5 text-xs text-[#242424]"
            >
              {formFeedback}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-full border border-[#11121B]/20 px-4 py-2 text-xs font-medium text-[#242424] hover:bg-[#FAF8F2]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
            >
              Preview Save
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
