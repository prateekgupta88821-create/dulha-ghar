import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Archive,
  Image as ImageIcon,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react'
import StatusBadge from '../../components/admin/StatusBadge'
import ConfirmationModal from '../../components/common/ConfirmationModal'
import DataTable from '../../components/common/DataTable'
import EmptyState from '../../components/common/EmptyState'
import ErrorMessage from '../../components/common/ErrorMessage'
import FormInput from '../../components/common/FormInput'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import Modal from '../../components/common/Modal'
import { BRAND_CONFIG } from '../../config/brand'
import { useAuth } from '../../hooks/useAuth'
import {
  createProduct,
  deleteProduct,
  fetchProductsWithStats,
  removeProductImage,
  setProductActiveStatus,
  updateProduct,
  uploadProductImage,
} from '../../services/productService'
import {
  PRODUCT_CATEGORIES,
  validateProductForm,
  validateProductImageFile,
} from '../../utils/productValidation'

const INITIAL_PRODUCT_FORM = {
  sku: '',
  name: '',
  category: PRODUCT_CATEGORIES[0],
  description: '',
  price: '',
  originalPrice: '',
  stockQuantity: '0',
  isActive: true,
  imageUrl: '',
  imagePath: '',
}

const STATUS_FILTER_OPTIONS = [
  'All',
  'Active',
  'Low Stock',
  'Out of Stock',
  'Archived',
]

export default function AdminProductsPage() {
  const { role } = useAuth()
  const canManage = role === 'owner' || role === 'staff'
  const isOwner = role === 'owner'
  const fileInputRef = useRef(null)

  const [products, setProducts] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [feedback, setFeedback] = useState('')

  const [searchTerm, setSearchTerm] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [statusFilter, setStatusFilter] = useState('All')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState(null)
  const [formValues, setFormValues] = useState(INITIAL_PRODUCT_FORM)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [localPreviewUrl, setLocalPreviewUrl] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const [archiveTarget, setArchiveTarget] = useState(null)
  const [isArchiving, setIsArchiving] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const loadProducts = useCallback(async ({ showSpinner = true } = {}) => {
    if (showSpinner) setIsLoading(true)
    setLoadError('')
    try {
      const list = await fetchProductsWithStats()
      setProducts(list)
    } catch (err) {
      setLoadError(err?.message || 'Unable to load showroom products.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchProductsWithStats()
      .then((list) => {
        if (active) setProducts(list)
      })
      .catch((err) => {
        if (active) {
          setLoadError(err?.message || 'Unable to load showroom products.')
        }
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    return () => {
      if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(localPreviewUrl)
      }
    }
  }, [localPreviewUrl])

  const categoryOptions = useMemo(() => {
    const merged = [...PRODUCT_CATEGORIES]
    for (const item of products) {
      if (item.category && !merged.includes(item.category)) {
        merged.push(item.category)
      }
    }
    return ['All', ...merged]
  }, [products])

  const summary = useMemo(() => {
    const total = products.length
    const activeCount = products.filter((p) => p.isActive).length
    const lowStockCount = products.filter(
      (p) => p.isActive && p.stockQuantity > 0 && p.stockQuantity <= 5
    ).length
    const outOfStockCount = products.filter(
      (p) => p.isActive && p.stockQuantity <= 0
    ).length
    return { total, activeCount, lowStockCount, outOfStockCount }
  }, [products])

  const filteredProducts = useMemo(() => {
    const query = searchTerm.trim().toLowerCase()
    return products.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false
      }
      if (statusFilter === 'Active' && !item.isActive) return false
      if (statusFilter === 'Archived' && item.isActive) return false
      if (
        statusFilter === 'Low Stock' &&
        !(item.isActive && item.stockQuantity > 0 && item.stockQuantity <= 5)
      ) {
        return false
      }
      if (
        statusFilter === 'Out of Stock' &&
        !(item.isActive && item.stockQuantity <= 0)
      ) {
        return false
      }
      if (!query) return true
      return (
        item.sku.toLowerCase().includes(query) ||
        item.name.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query) ||
        item.description.toLowerCase().includes(query)
      )
    })
  }, [products, searchTerm, categoryFilter, statusFilter])

  const resetModalState = () => {
    if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(localPreviewUrl)
    }
    setSelectedFile(null)
    setLocalPreviewUrl('')
    setFieldErrors({})
    setFormError('')
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleOpenCreate = () => {
    resetModalState()
    setEditingProduct(null)
    setFormValues(INITIAL_PRODUCT_FORM)
    setModalOpen(true)
  }

  const handleOpenEdit = (product) => {
    resetModalState()
    setEditingProduct(product)
    setFormValues({
      sku: product.sku,
      name: product.name,
      category: product.category || PRODUCT_CATEGORIES[0],
      description: product.description ?? '',
      price: String(product.price ?? ''),
      originalPrice:
        product.originalPrice !== null && product.originalPrice !== undefined
          ? String(product.originalPrice)
          : '',
      stockQuantity: String(product.stockQuantity ?? 0),
      isActive: Boolean(product.isActive),
      imageUrl: product.imageUrl ?? '',
      imagePath: product.imagePath ?? '',
    })
    setModalOpen(true)
  }

  const handleFileChange = (event) => {
    const file = event.target.files?.[0] ?? null
    setFieldErrors((prev) => ({ ...prev, image: undefined }))
    setFormError('')

    if (!file) {
      setSelectedFile(null)
      if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(localPreviewUrl)
      }
      setLocalPreviewUrl('')
      return
    }

    const validation = validateProductImageFile(file)
    if (!validation.valid) {
      setSelectedFile(null)
      setFieldErrors((prev) => ({ ...prev, image: validation.error }))
      if (fileInputRef.current) {
        fileInputRef.current.value = ''
      }
      return
    }

    if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(localPreviewUrl)
    }
    setSelectedFile(file)
    setLocalPreviewUrl(URL.createObjectURL(file))
  }

  const handleRemoveImage = () => {
    if (localPreviewUrl && localPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(localPreviewUrl)
    }
    setSelectedFile(null)
    setLocalPreviewUrl('')
    setFormValues((prev) => ({ ...prev, imageUrl: '', imagePath: '' }))
    setFieldErrors((prev) => ({ ...prev, image: undefined }))
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    setFeedback('')

    if (!canManage) {
      setFormError('Only active showroom staff or owner accounts may manage products.')
      return
    }

    const validation = validateProductForm({
      sku: formValues.sku,
      name: formValues.name,
      category: formValues.category,
      description: formValues.description,
      price: formValues.price,
      originalPrice: formValues.originalPrice,
      stockQuantity: formValues.stockQuantity,
      isActive: formValues.isActive,
      editingProductId: editingProduct?.id ?? null,
      existingProducts: products,
    })

    setFieldErrors(validation.errors)
    if (!validation.isValid) {
      setFormError(Object.values(validation.errors)[0])
      return
    }

    setIsSaving(true)
    let newlyUploadedPath = null

    try {
      let nextImageUrl = formValues.imageUrl || null
      let nextImagePath = formValues.imagePath || null

      if (selectedFile) {
        const uploaded = await uploadProductImage({ file: selectedFile })
        nextImageUrl = uploaded.imageUrl
        nextImagePath = uploaded.imagePath
        newlyUploadedPath = uploaded.imagePath
      }

      if (editingProduct) {
        await updateProduct({
          productId: editingProduct.id,
          ...validation.normalized,
          imageUrl: nextImageUrl,
          imagePath: nextImagePath,
          previousImagePath: editingProduct.imagePath || null,
        })
        setFeedback(`Updated "${validation.normalized.name}" (${validation.normalized.sku}).`)
      } else {
        await createProduct({
          ...validation.normalized,
          imageUrl: nextImageUrl,
          imagePath: nextImagePath,
        })
        setFeedback(`Added "${validation.normalized.name}" (${validation.normalized.sku}) to catalog.`)
      }

      setModalOpen(false)
      resetModalState()
      await loadProducts({ showSpinner: false })
    } catch (err) {
      if (newlyUploadedPath) {
        await removeProductImage({ imagePath: newlyUploadedPath })
      }
      setFormError(err?.message || 'Unable to save product details.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleToggleArchive = async (product) => {
    if (!canManage) return
    if (product.isActive) {
      setArchiveTarget(product)
      return
    }

    setLoadError('')
    setFeedback('')
    setIsArchiving(true)
    try {
      await setProductActiveStatus({ productId: product.id, isActive: true })
      setFeedback(`Restored "${product.name}" (${product.sku}) to active catalog.`)
      await loadProducts({ showSpinner: false })
    } catch (err) {
      setLoadError(err?.message || 'Unable to restore product.')
    } finally {
      setIsArchiving(false)
    }
  }

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return
    setIsArchiving(true)
    setLoadError('')
    setFeedback('')

    try {
      await setProductActiveStatus({
        productId: archiveTarget.id,
        isActive: false,
      })
      setFeedback(
        `Archived "${archiveTarget.name}" (${archiveTarget.sku}). Historical bill records remain intact.`
      )
      setArchiveTarget(null)
      await loadProducts({ showSpinner: false })
    } catch (err) {
      setArchiveTarget(null)
      setLoadError(err?.message || 'Unable to archive product.')
    } finally {
      setIsArchiving(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    setLoadError('')
    setFeedback('')

    try {
      await deleteProduct({
        productId: deleteTarget.id,
        imagePath: deleteTarget.imagePath || null,
      })
      setFeedback(`Deleted product "${deleteTarget.name}" (${deleteTarget.sku}).`)
      setDeleteTarget(null)
      await loadProducts({ showSpinner: false })
    } catch (err) {
      setDeleteTarget(null)
      setLoadError(err?.message || 'Unable to delete product.')
    } finally {
      setIsDeleting(false)
    }
  }

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    categoryFilter !== 'All' ||
    statusFilter !== 'All'

  const clearFilters = () => {
    setSearchTerm('')
    setCategoryFilter('All')
    setStatusFilter('All')
  }

  const columns = [
    {
      key: 'name',
      header: 'Product',
      render: (row) => (
        <div className="flex items-center gap-3">
          {row.imageUrl ? (
            <img
              src={row.imageUrl}
              alt={row.name}
              className="h-11 w-11 shrink-0 rounded-xl border border-[#D4AF37]/40 bg-[#FAF8F2] object-cover"
            />
          ) : (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#11121B]/10 bg-[#FAF8F2] text-[#777777]">
              <Package className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <p className="font-medium text-[#11121B]">{row.name}</p>
            {row.description ? (
              <p className="max-w-xs truncate text-xs text-[#777777]">
                {row.description}
              </p>
            ) : (
              <p className="text-xs text-[#777777]/70">No description</p>
            )}
          </div>
        </div>
      ),
    },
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
    { key: 'category', header: 'Category', nowrap: true },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <div className="text-right tabular-nums">
          <p className="font-semibold text-[#11121B]">{row.priceFormatted}</p>
          {row.originalPrice !== null && row.originalPrice > row.price && (
            <p className="text-xs text-[#777777] line-through">
              {row.originalPriceFormatted}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'stockQuantity',
      header: 'Stock',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <div className="text-right tabular-nums">
          <p className="font-semibold text-[#11121B]">{row.stockQuantity}</p>
          {row.linkedOrderCount > 0 && (
            <p className="text-[11px] text-[#777777]">
              {row.unitsSold} sold · {row.linkedOrderCount} bill(s)
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'availabilityStatus',
      header: 'Status',
      nowrap: true,
      render: (row) => <StatusBadge status={row.availabilityStatus} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            onClick={() => handleOpenEdit(row)}
            disabled={!canManage}
            className="inline-flex items-center gap-1 rounded-full border border-[#11121B]/20 bg-white px-3 py-1.5 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2] disabled:opacity-50"
          >
            <Pencil className="h-3 w-3" aria-hidden="true" />
            Edit
          </button>

          <button
            type="button"
            onClick={() => handleToggleArchive(row)}
            disabled={!canManage || isArchiving}
            title={
              row.isActive
                ? 'Archive product (hide from active catalog while preserving bills)'
                : 'Restore product to active catalog'
            }
            className="inline-flex items-center gap-1 rounded-full border border-[#11121B]/20 bg-white px-3 py-1.5 text-xs font-medium text-[#242424] hover:bg-[#FAF8F2] disabled:opacity-50"
          >
            {row.isActive ? (
              <>
                <Archive className="h-3 w-3" aria-hidden="true" />
                Archive
              </>
            ) : (
              <>
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Restore
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setDeleteTarget(row)}
            disabled={!isOwner || !row.canDelete}
            title={
              !isOwner
                ? 'Only showroom owners can permanently delete products'
                : row.canDelete
                  ? 'Delete product permanently'
                  : 'Linked to showroom bills — archive instead to preserve billing history'
            }
            className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:border-stone-200 disabled:text-stone-400"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            Delete
          </button>
        </div>
      ),
    },
  ]

  const displayedPreviewUrl = localPreviewUrl || formValues.imageUrl
  const categorySelectOptions = useMemo(() => {
    if (
      formValues.category &&
      !PRODUCT_CATEGORIES.includes(formValues.category)
    ) {
      return [...PRODUCT_CATEGORIES, formValues.category]
    }
    return PRODUCT_CATEGORIES
  }, [formValues.category])

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            Products
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Manage {BRAND_CONFIG.shopName} showroom apparel collections, live
            inventory, and pricing. Verified bills of ₹1,000+ automatically earn
            1 Gift Club stamp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/40 bg-white px-3.5 py-2 text-xs font-medium text-[#242424]">
            <ShieldCheck
              className="h-3.5 w-3.5 text-[#D4AF37]"
              aria-hidden="true"
            />
            Live Supabase Catalog
          </span>

          <button
            type="button"
            onClick={() => loadProducts({ showSpinner: true })}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/15 bg-white px-3.5 py-2 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleOpenCreate}
            disabled={!canManage}
            className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2.5 text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Product
          </button>
        </div>
      </div>

      <ErrorMessage
        message={loadError}
        onRetry={() => loadProducts({ showSpinner: true })}
      />

      {feedback && (
        <p
          role="status"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-950"
        >
          {feedback}
        </p>
      )}

      {isLoading ? (
        <LoadingSpinner
          size="lg"
          label="Loading showroom products..."
          centered
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#11121B]/10 bg-white p-4">
              <p className="text-xs font-medium text-[#777777]">Total SKUs</p>
              <p className="mt-1 font-display text-2xl font-semibold text-[#11121B]">
                {summary.total}
              </p>
            </div>
            <div className="rounded-2xl border border-[#11121B]/10 bg-white p-4">
              <p className="text-xs font-medium text-[#777777]">
                Active Catalog
              </p>
              <p className="mt-1 font-display text-2xl font-semibold text-[#11121B]">
                {summary.activeCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#11121B]/10 bg-white p-4">
              <p className="text-xs font-medium text-[#777777]">
                Low Stock (1–5)
              </p>
              <p className="mt-1 font-display text-2xl font-semibold text-amber-800">
                {summary.lowStockCount}
              </p>
            </div>
            <div className="rounded-2xl border border-[#11121B]/10 bg-white p-4">
              <p className="text-xs font-medium text-[#777777]">Out of Stock</p>
              <p className="mt-1 font-display text-2xl font-semibold text-red-700">
                {summary.outOfStockCount}
              </p>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-[#11121B]/10 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative min-w-[240px] flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#777777]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search products"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search by SKU, name, category, or description..."
                  className="w-full rounded-full border border-[#11121B]/15 bg-[#FAF8F2]/60 py-2 pr-4 pl-10 text-sm text-[#242424] placeholder:text-[#777777]/75 focus:border-[#D4AF37] focus:bg-white focus:outline-none"
                />
              </div>

              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label="Filter by inventory status"
              >
                {STATUS_FILTER_OPTIONS.map((statusOption) => (
                  <button
                    key={statusOption}
                    type="button"
                    onClick={() => setStatusFilter(statusOption)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                      statusFilter === statusOption
                        ? 'border border-[#D4AF37] bg-[#11121B] text-[#D4AF37]'
                        : 'border border-[#11121B]/15 bg-white text-[#242424] hover:bg-[#FAF8F2]'
                    }`}
                  >
                    {statusOption}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="flex flex-wrap gap-2"
                role="group"
                aria-label="Filter by category"
              >
                {categoryOptions.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] ${
                      categoryFilter === cat
                        ? 'border border-[#D4AF37] bg-[#11121B] text-[#D4AF37]'
                        : 'border border-[#11121B]/15 bg-white text-[#242424] hover:bg-[#FAF8F2]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <p className="text-xs text-[#777777]">
                Showing {filteredProducts.length} of {products.length} product(s)
              </p>
            </div>
          </div>

          {products.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No products in catalog"
              description="Add your first showroom garment or accessory to start managing real Supabase inventory."
              action={
                canManage && (
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Add First Product
                  </button>
                )
              }
            />
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No matching products"
              description="No catalog items match your search query or selected filters."
              action={
                hasActiveFilters && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="rounded-full border border-[#11121B]/20 bg-white px-4 py-2 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2]"
                  >
                    Clear Filters
                  </button>
                )
              }
            />
          ) : (
            <DataTable
              columns={columns}
              rows={filteredProducts}
              caption={`${BRAND_CONFIG.shopName} product catalog`}
            />
          )}
        </>
      )}

      {/* Add / Edit Product Modal */}
      <Modal
        isOpen={modalOpen}
        title={
          editingProduct
            ? `Edit Product — ${editingProduct.name}`
            : `Add ${BRAND_CONFIG.shopName} Product`
        }
        subtitle="Changes save directly to your Supabase showroom catalog"
        onClose={() => !isSaving && setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <ErrorMessage message={formError} />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput
              id="prod-sku"
              name="sku"
              label="SKU / Product Code"
              value={formValues.sku}
              onChange={(e) => {
                setFormValues({ ...formValues, sku: e.target.value })
                setFieldErrors((prev) => ({ ...prev, sku: undefined }))
              }}
              placeholder="DG-SHW-021"
              error={fieldErrors.sku}
              disabled={isSaving}
            />

            <FormInput
              id="prod-category"
              name="category"
              label="Category"
              as="select"
              value={formValues.category}
              onChange={(e) => {
                setFormValues({ ...formValues, category: e.target.value })
                setFieldErrors((prev) => ({ ...prev, category: undefined }))
              }}
              error={fieldErrors.category}
              disabled={isSaving}
            >
              {categorySelectOptions.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </FormInput>
          </div>

          <FormInput
            id="prod-name"
            name="name"
            label="Product Name"
            value={formValues.name}
            onChange={(e) => {
              setFormValues({ ...formValues, name: e.target.value })
              setFieldErrors((prev) => ({ ...prev, name: undefined }))
            }}
            placeholder="Embroidered Ivory Silk Sherwani"
            error={fieldErrors.name}
            disabled={isSaving}
          />

          <FormInput
            id="prod-description"
            name="description"
            label="Description (Optional)"
            as="textarea"
            rows={2}
            value={formValues.description}
            onChange={(e) => {
              setFormValues({ ...formValues, description: e.target.value })
              setFieldErrors((prev) => ({ ...prev, description: undefined }))
            }}
            placeholder="Fabric, embroidery details, or showroom sizing notes"
            error={fieldErrors.description}
            disabled={isSaving}
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <FormInput
              id="prod-price"
              name="price"
              label="Selling Price (INR)"
              type="number"
              min="0"
              step="0.01"
              value={formValues.price}
              onChange={(e) => {
                setFormValues({ ...formValues, price: e.target.value })
                setFieldErrors((prev) => ({ ...prev, price: undefined }))
              }}
              placeholder="18500"
              error={fieldErrors.price}
              disabled={isSaving}
            />

            <FormInput
              id="prod-original-price"
              name="originalPrice"
              label="Original Price (Optional)"
              type="number"
              min="0"
              step="0.01"
              value={formValues.originalPrice}
              onChange={(e) => {
                setFormValues({ ...formValues, originalPrice: e.target.value })
                setFieldErrors((prev) => ({
                  ...prev,
                  originalPrice: undefined,
                }))
              }}
              placeholder="21500"
              error={fieldErrors.originalPrice}
              disabled={isSaving}
            />

            <FormInput
              id="prod-stock"
              name="stockQuantity"
              label="Stock Quantity"
              type="number"
              min="0"
              step="1"
              value={formValues.stockQuantity}
              onChange={(e) => {
                setFormValues({
                  ...formValues,
                  stockQuantity: e.target.value,
                })
                setFieldErrors((prev) => ({
                  ...prev,
                  stockQuantity: undefined,
                }))
              }}
              error={fieldErrors.stockQuantity}
              disabled={isSaving}
            />
          </div>

          {/* Product Image Upload (Supabase Storage `product-images`) */}
          <div className="space-y-2 rounded-2xl border border-[#11121B]/10 bg-[#FAF8F2]/70 p-4">
            <label
              htmlFor="product-image-input"
              className="block text-sm font-medium text-[#242424]"
            >
              Product Image (JPG, PNG, or WebP · Max 2 MB)
            </label>

            <div className="flex flex-wrap items-center gap-4">
              {displayedPreviewUrl ? (
                <img
                  src={displayedPreviewUrl}
                  alt="Product preview"
                  className="h-16 w-16 rounded-2xl border border-[#D4AF37]/50 bg-white object-cover"
                />
              ) : (
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-dashed border-[#11121B]/25 bg-white text-[#777777]">
                  <ImageIcon className="h-6 w-6" aria-hidden="true" />
                </span>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  id="product-image-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  disabled={isSaving}
                  className="sr-only"
                />
                <label
                  htmlFor="product-image-input"
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#D4AF37] bg-[#11121B] px-3.5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  {displayedPreviewUrl ? 'Change Image' : 'Upload Image'}
                </label>

                {displayedPreviewUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    disabled={isSaving}
                    className="rounded-full border border-[#11121B]/20 bg-white px-3 py-2 text-xs font-medium text-[#242424] hover:bg-[#FAF8F2]"
                  >
                    Remove Image
                  </button>
                )}
              </div>
            </div>

            {selectedFile && (
              <p className="text-xs text-[#777777]">
                Ready to upload: <strong>{selectedFile.name}</strong> (
                {Math.round(selectedFile.size / 1024)} KB)
              </p>
            )}

            {fieldErrors.image && (
              <p role="alert" className="text-xs text-red-700">
                {fieldErrors.image}
              </p>
            )}
          </div>

          <label
            htmlFor="product-active"
            className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[#11121B]/10 bg-[#FAF8F2] p-3.5 text-sm text-[#242424]"
          >
            <input
              id="product-active"
              name="isActive"
              type="checkbox"
              checked={formValues.isActive}
              onChange={(e) =>
                setFormValues({ ...formValues, isActive: e.target.checked })
              }
              disabled={isSaving}
              className="h-4 w-4 rounded border-[#11121B]/30 text-[#11121B] focus:ring-[#D4AF37]"
            />
            <span>Active product (available in showroom billing catalog)</span>
          </label>

          <div className="flex justify-end gap-2 border-t border-[#11121B]/10 pt-3">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              disabled={isSaving}
              className="rounded-full border border-[#11121B]/20 px-4 py-2 text-xs font-medium text-[#242424] hover:bg-[#FAF8F2]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1d1f2e] disabled:opacity-60"
            >
              {isSaving && <LoadingSpinner size="sm" />}
              <span>{editingProduct ? 'Save Changes' : 'Create Product'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Archive Confirmation Modal */}
      <ConfirmationModal
        isOpen={Boolean(archiveTarget)}
        variant="default"
        title={`Archive "${archiveTarget?.name ?? ''}"?`}
        subtitle="Hide From Active Catalog"
        message={`Archive "${archiveTarget?.name ?? ''}" (${archiveTarget?.sku ?? ''})? Archived products stay hidden from active billing & customer views while preserving all past bill records. You can restore it anytime.`}
        confirmLabel="Confirm Archive"
        isLoading={isArchiving}
        onConfirm={handleConfirmArchive}
        onClose={() => !isArchiving && setArchiveTarget(null)}
      />

      {/* Safe Unlinked Product Delete Confirmation */}
      <ConfirmationModal
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={`Delete product "${deleteTarget?.name ?? ''}"?`}
        subtitle="Permanent Catalog Removal"
        message={`Permanently delete "${deleteTarget?.name ?? ''}" (${deleteTarget?.sku ?? ''})? This is only allowed because no showroom bills reference this product.`}
        confirmLabel="Confirm Delete"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => !isDeleting && setDeleteTarget(null)}
      />
    </div>
  )
}
