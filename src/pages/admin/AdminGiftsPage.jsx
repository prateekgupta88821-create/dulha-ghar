import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Gift,
  Image as ImageIcon,
  Pencil,
  Plus,
  RefreshCw,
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
import RewardCard from '../../components/loyalty/RewardCard'
import { BRAND_CONFIG } from '../../config/brand'
import { useAuth } from '../../hooks/useAuth'
import {
  createGift,
  deleteGift,
  fetchGiftsWithStats,
  updateGift,
  uploadGiftImage,
} from '../../services/giftService'
import {
  ALLOWED_MILESTONE_STAMPS,
  TIER_BY_MILESTONE,
  validateGiftForm,
  validateGiftImageFile,
} from '../../utils/giftValidation'

const INITIAL_GIFT_FORM = {
  title: '',
  milestoneStamps: '3',
  voucherPrefix: '',
  description: '',
  stockQuantity: '25',
  isActive: true,
  imageUrl: '',
  imagePath: '',
}

export default function AdminGiftsPage() {
  const { role } = useAuth()
  const isOwner = role === 'owner'
  const fileInputRef = useRef(null)

  const [gifts, setGifts] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [statusFilter, setStatusFilter] = useState('All')
  const [feedback, setFeedback] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [editingGift, setEditingGift] = useState(null)
  const [formValues, setFormValues] = useState(INITIAL_GIFT_FORM)
  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [selectedFile, setSelectedFile] = useState(null)
  const [localPreviewUrl, setLocalPreviewUrl] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const [deleteTarget, setDeleteTarget] = useState(null)
  const [isDeleting, setIsDeleting] = useState(false)

  const loadGifts = useCallback(async ({ showSpinner = true } = {}) => {
    if (showSpinner) setIsLoading(true)
    setLoadError('')
    try {
      const list = await fetchGiftsWithStats()
      setGifts(list)
    } catch (err) {
      setLoadError(err?.message || 'Unable to load Gift Club rewards.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchGiftsWithStats()
      .then((list) => {
        if (active) setGifts(list)
      })
      .catch((err) => {
        if (active) {
          setLoadError(err?.message || 'Unable to load Gift Club rewards.')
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

  const filteredGifts = useMemo(() => {
    if (statusFilter === 'Active') return gifts.filter((g) => g.isActive)
    if (statusFilter === 'Inactive') return gifts.filter((g) => !g.isActive)
    return gifts
  }, [gifts, statusFilter])

  const activeMilestones = useMemo(
    () => gifts.filter((g) => g.isActive),
    [gifts]
  )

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
    setEditingGift(null)
    const freeMilestone =
      ALLOWED_MILESTONE_STAMPS.find(
        (m) => !gifts.some((g) => g.isActive && g.milestoneStamps === m)
      ) ?? 3
    setFormValues({
      ...INITIAL_GIFT_FORM,
      milestoneStamps: String(freeMilestone),
      isActive: !gifts.some(
        (g) => g.isActive && g.milestoneStamps === freeMilestone
      ),
    })
    setModalOpen(true)
  }

  const handleOpenEdit = (gift) => {
    resetModalState()
    setEditingGift(gift)
    setFormValues({
      title: gift.title,
      milestoneStamps: String(gift.milestoneStamps),
      voucherPrefix: gift.voucherPrefix,
      description: gift.description,
      stockQuantity: String(gift.stockQuantity),
      isActive: Boolean(gift.isActive),
      imageUrl: gift.imageUrl ?? '',
      imagePath: gift.imagePath ?? '',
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

    const validation = validateGiftImageFile(file)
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

    if (!isOwner) {
      setFormError('Only active showroom owner accounts may manage gifts.')
      return
    }

    const validation = validateGiftForm({
      title: formValues.title,
      description: formValues.description,
      milestoneStamps: formValues.milestoneStamps,
      voucherPrefix: formValues.voucherPrefix,
      stockQuantity: formValues.stockQuantity,
      isActive: formValues.isActive,
      editingGiftId: editingGift?.id ?? null,
      existingGifts: gifts,
    })

    setFieldErrors(validation.errors)
    if (!validation.isValid) {
      setFormError(Object.values(validation.errors)[0])
      return
    }

    setIsSaving(true)
    try {
      let nextImageUrl = formValues.imageUrl || null
      let nextImagePath = formValues.imagePath || null

      if (selectedFile) {
        const uploaded = await uploadGiftImage({ file: selectedFile })
        nextImageUrl = uploaded.imageUrl
        nextImagePath = uploaded.imagePath
      }

      if (editingGift) {
        await updateGift({
          giftId: editingGift.id,
          ...validation.normalized,
          imageUrl: nextImageUrl,
          imagePath: nextImagePath,
        })
        setFeedback(
          `Updated "${validation.normalized.title}" (${validation.normalized.milestoneStamps} Stamps). Existing reward history remains preserved.`
        )
      } else {
        await createGift({
          ...validation.normalized,
          imageUrl: nextImageUrl,
          imagePath: nextImagePath,
        })
        setFeedback(
          `Added new gift "${validation.normalized.title}" for the ${validation.normalized.milestoneStamps}-stamp milestone.`
        )
      }

      setModalOpen(false)
      resetModalState()
      await loadGifts({ showSpinner: false })
    } catch (err) {
      setFormError(err?.message || 'Unable to save gift details.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    setIsDeleting(true)
    setLoadError('')
    setFeedback('')

    try {
      await deleteGift({
        giftId: deleteTarget.id,
        imagePath: deleteTarget.imagePath || null,
      })
      setFeedback(`Deleted gift "${deleteTarget.title}".`)
      setDeleteTarget(null)
      await loadGifts({ showSpinner: false })
    } catch (err) {
      setDeleteTarget(null)
      setLoadError(err?.message || 'Unable to delete gift.')
    } finally {
      setIsDeleting(false)
    }
  }

  const columns = [
    {
      key: 'milestoneStamps',
      header: 'Milestone',
      nowrap: true,
      render: (row) => (
        <span className="rounded-full bg-[#11121B] px-2.5 py-1 text-xs font-semibold text-[#D4AF37]">
          {row.milestoneStamps} Stamps
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Gift',
      render: (row) => (
        <div className="flex items-center gap-3">
          {row.imageUrl ? (
            <img
              src={row.imageUrl}
              alt={row.title}
              className="h-10 w-10 shrink-0 rounded-xl border border-[#D4AF37]/40 object-cover"
            />
          ) : (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#11121B]/10 bg-[#FAF8F2] text-[#777777]">
              <Gift className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <p className="font-medium text-[#11121B]">{row.title}</p>
            <p className="max-w-xs truncate text-xs text-[#777777]">
              {row.description}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: 'voucherPrefix',
      header: 'Voucher Prefix',
      nowrap: true,
      render: (row) => (
        <span className="font-mono text-xs text-[#242424]">
          {row.voucherPrefix}
        </span>
      ),
    },
    {
      key: 'stockQuantity',
      header: 'Available Qty',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <span className="font-semibold tabular-nums text-[#11121B]">
          {row.stockQuantity}
        </span>
      ),
    },
    {
      key: 'linkedCustomerRewards',
      header: 'Claimed / Linked',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <span className="text-xs tabular-nums text-[#777777]">
          {row.redeemedCount} redeemed / {row.linkedCustomerRewards} issued
        </span>
      ),
    },
    {
      key: 'availabilityStatus',
      header: 'Availability',
      nowrap: true,
      render: (row) => <StatusBadge status={row.availabilityStatus} />,
    },
    {
      key: 'action',
      header: 'Actions',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => handleOpenEdit(row)}
            disabled={!isOwner}
            className="inline-flex items-center gap-1 rounded-full border border-[#11121B]/20 bg-white px-3 py-1.5 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2] disabled:opacity-50"
          >
            <Pencil className="h-3 w-3" aria-hidden="true" />
            Edit
          </button>

          <button
            type="button"
            onClick={() => setDeleteTarget(row)}
            disabled={!isOwner || !row.canDelete}
            title={
              row.canDelete
                ? 'Delete gift'
                : 'Linked to customer rewards — deactivate instead to preserve history'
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            Gifts Management
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Manage {BRAND_CONFIG.loyaltyProgramName} rewards for 3, 6, and 9
            stamp milestones, gift imagery, and inventory levels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/40 bg-white px-3.5 py-2 text-xs font-medium text-[#242424]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
            Owner-Only Controls
          </span>

          <button
            type="button"
            onClick={() => loadGifts({ showSpinner: true })}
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
            disabled={!isOwner}
            className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2.5 text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Gift
          </button>
        </div>
      </div>

      <ErrorMessage
        message={loadError}
        onRetry={() => loadGifts({ showSpinner: true })}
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
        <LoadingSpinner size="lg" label="Loading showroom gifts..." centered />
      ) : (
        <>
          {activeMilestones.length > 0 && (
            <div className="grid gap-4 md:grid-cols-3">
              {activeMilestones.map((gift) => (
                <RewardCard
                  key={gift.id}
                  tier={gift.tierCode}
                  title={gift.title}
                  description={gift.description}
                  imageUrl={gift.imageUrl}
                  stampsRequired={gift.milestoneStamps}
                  statusSlot={<StatusBadge status={gift.availabilityStatus} />}
                  footerSlot={
                    <div className="flex items-center justify-between text-xs text-[#777777]">
                      <span>
                        Stock:{' '}
                        <strong className="text-[#11121B]">
                          {gift.stockQuantity}
                        </strong>
                      </span>
                      <span>{gift.redeemedCount} claimed</span>
                    </div>
                  }
                />
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label="Filter gifts"
            >
              {['All', 'Active', 'Inactive'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded-full px-4 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] ${
                    statusFilter === tab
                      ? 'border border-[#D4AF37] bg-[#11121B] text-[#D4AF37]'
                      : 'border border-[#11121B]/15 bg-white text-[#242424] hover:bg-[#FAF8F2]'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            <p className="text-xs text-[#777777]">
              Gifts linked to customer rewards cannot be deleted; edit and
              deactivate them to preserve reward history.
            </p>
          </div>

          {filteredGifts.length === 0 ? (
            <EmptyState
              icon={Gift}
              title="No gifts found"
              description="No rewards match the selected status filter."
            />
          ) : (
            <DataTable
              columns={columns}
              rows={filteredGifts}
              caption="Showroom gift catalog and inventory"
            />
          )}
        </>
      )}

      {/* Add / Edit Gift Modal */}
      <Modal
        isOpen={modalOpen}
        title={
          editingGift
            ? `Edit Gift — ${editingGift.title}`
            : 'Add New Showroom Gift'
        }
        subtitle="Only one active gift is allowed per 3, 6, and 9 stamp milestone"
        onClose={() => !isSaving && setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <ErrorMessage message={formError} />

          <FormInput
            id="gift-title"
            name="title"
            label="Gift Name"
            value={formValues.title}
            onChange={(e) => {
              setFormValues({ ...formValues, title: e.target.value })
              setFieldErrors((prev) => ({ ...prev, title: undefined }))
            }}
            placeholder="Silk Stole Gift Hamper"
            error={fieldErrors.title}
            disabled={isSaving}
          />

          <FormInput
            id="gift-description"
            name="description"
            label="Gift Description"
            as="textarea"
            rows={3}
            value={formValues.description}
            onChange={(e) => {
              setFormValues({ ...formValues, description: e.target.value })
              setFieldErrors((prev) => ({ ...prev, description: undefined }))
            }}
            placeholder="Describe the showroom gift and redemption terms"
            error={fieldErrors.description}
            disabled={isSaving}
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <FormInput
              id="gift-stamps"
              name="milestoneStamps"
              label="Required Stamps"
              as="select"
              value={formValues.milestoneStamps}
              onChange={(e) => {
                setFormValues({
                  ...formValues,
                  milestoneStamps: e.target.value,
                })
                setFieldErrors((prev) => ({
                  ...prev,
                  milestoneStamps: undefined,
                }))
              }}
              error={fieldErrors.milestoneStamps}
              disabled={isSaving}
            >
              {ALLOWED_MILESTONE_STAMPS.map((m) => (
                <option key={m} value={String(m)}>
                  {m} Stamps ({TIER_BY_MILESTONE[m]})
                </option>
              ))}
            </FormInput>

            <FormInput
              id="gift-prefix"
              name="voucherPrefix"
              label="Voucher Prefix"
              value={formValues.voucherPrefix}
              onChange={(e) => {
                setFormValues({ ...formValues, voucherPrefix: e.target.value })
                setFieldErrors((prev) => ({
                  ...prev,
                  voucherPrefix: undefined,
                }))
              }}
              placeholder="DG-GIFT-03"
              error={fieldErrors.voucherPrefix}
              disabled={isSaving}
            />

            <FormInput
              id="gift-stock"
              name="stockQuantity"
              label="Available Quantity"
              type="number"
              min="0"
              step="1"
              value={formValues.stockQuantity}
              onChange={(e) => {
                setFormValues({ ...formValues, stockQuantity: e.target.value })
                setFieldErrors((prev) => ({
                  ...prev,
                  stockQuantity: undefined,
                }))
              }}
              error={fieldErrors.stockQuantity}
              disabled={isSaving}
            />
          </div>

          {/* Gift Image Upload (Supabase Storage) */}
          <div className="space-y-2 rounded-2xl border border-[#11121B]/10 bg-[#FAF8F2]/70 p-4">
            <label
              htmlFor="gift-image-input"
              className="block text-sm font-medium text-[#242424]"
            >
              Gift Image (JPG, PNG, or WebP · Max 2 MB)
            </label>

            <div className="flex flex-wrap items-center gap-4">
              {displayedPreviewUrl ? (
                <img
                  src={displayedPreviewUrl}
                  alt="Gift preview"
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
                  id="gift-image-input"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileChange}
                  disabled={isSaving}
                  className="sr-only"
                />
                <label
                  htmlFor="gift-image-input"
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
            htmlFor="gift-active"
            className="flex cursor-pointer items-center gap-3 rounded-2xl border border-[#11121B]/10 bg-[#FAF8F2] p-3.5 text-sm text-[#242424]"
          >
            <input
              id="gift-active"
              name="isActive"
              type="checkbox"
              checked={formValues.isActive}
              onChange={(e) => {
                setFormValues({ ...formValues, isActive: e.target.checked })
                setFieldErrors((prev) => ({
                  ...prev,
                  milestoneStamps: undefined,
                }))
              }}
              disabled={isSaving}
              className="h-4 w-4 rounded border-[#11121B]/30 text-[#11121B] focus:ring-[#D4AF37]"
            />
            <span>Active gift (visible &amp; claimable by customers)</span>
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
              <span>{editingGift ? 'Save Gift Changes' : 'Create Gift'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Safe Unlinked Gift Delete Confirmation */}
      <ConfirmationModal
        isOpen={Boolean(deleteTarget)}
        variant="danger"
        title={`Delete gift "${deleteTarget?.title ?? ''}"?`}
        subtitle="Permanent Catalog Removal"
        message={`Delete "${deleteTarget?.title ?? ''}" (${deleteTarget?.milestoneStamps ?? ''} Stamps)? This is only permitted because no customer rewards are linked to it.`}
        confirmLabel="Confirm Delete"
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => !isDeleting && setDeleteTarget(null)}
      />
    </div>
  )
}
