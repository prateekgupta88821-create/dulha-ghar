import { useState } from 'react'
import { Plus } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import AdminNoticeBanner from '../../components/admin/AdminNoticeBanner'
import StatusBadge from '../../components/admin/StatusBadge'
import DataTable from '../../components/common/DataTable'
import ErrorMessage from '../../components/common/ErrorMessage'
import FormInput from '../../components/common/FormInput'
import Modal from '../../components/common/Modal'
import RewardCard from '../../components/loyalty/RewardCard'
import { ADMIN_GIFTS } from '../../data/adminMockData'

const INITIAL_GIFT_FORM = {
  title: '',
  milestoneStamps: '3',
  voucherPrefix: '',
  description: '',
}

export default function AdminGiftsPage() {
  const [modalOpen, setModalOpen] = useState(false)
  const [formValues, setFormValues] = useState(INITIAL_GIFT_FORM)
  const [formError, setFormError] = useState('')
  const [feedback, setFeedback] = useState('')

  const handleOpenCreate = () => {
    setFormValues(INITIAL_GIFT_FORM)
    setFormError('')
    setFeedback('')
    setModalOpen(true)
  }

  const handleOpenEdit = (gift) => {
    setFormValues({
      title: gift.title,
      milestoneStamps: String(gift.milestoneStamps),
      voucherPrefix: gift.voucherPrefix,
      description: gift.description,
    })
    setFormError('')
    setFeedback('')
    setModalOpen(true)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    setFormError('')
    setFeedback('')

    if (!formValues.title.trim() || !formValues.voucherPrefix.trim()) {
      setFormError('Gift title and voucher prefix are required.')
      return
    }

    setFeedback(
      'UI preview only: Gift milestone validated. Connect Supabase to save reward rules.'
    )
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
      header: 'Gift Title',
      render: (row) => (
        <div>
          <p className="font-medium text-[#11121B]">{row.title}</p>
          <p className="text-xs text-[#777777]">{row.description}</p>
        </div>
      ),
    },
    {
      key: 'voucherPrefix',
      header: 'Voucher Code',
      nowrap: true,
      render: (row) => (
        <span className="font-mono text-xs text-[#242424]">
          {row.voucherPrefix}
        </span>
      ),
    },
    {
      key: 'redeemedCount',
      header: 'Redeemed',
      align: 'right',
      nowrap: true,
    },
    {
      key: 'status',
      header: 'Status',
      nowrap: true,
      render: (row) => <StatusBadge status={row.status} />,
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <button
          type="button"
          onClick={() => handleOpenEdit(row)}
          className="rounded-full border border-[#11121B]/20 bg-white px-3.5 py-1.5 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2]"
        >
          Configure
        </button>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            Gifts Management
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Configure GIFT (3), SUPER GIFT (6), and PREMIUM GIFT (9) for{' '}
            {BRAND_CONFIG.loyaltyProgramName}.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2.5 text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Gift Milestone
        </button>
      </div>

      <AdminNoticeBanner />

      <div className="grid gap-4 md:grid-cols-3">
        {ADMIN_GIFTS.filter((g) => g.status === 'Active').map((gift) => (
          <RewardCard
            key={gift.id}
            title={gift.title}
            description={gift.description}
            stampsRequired={gift.milestoneStamps}
            statusSlot={<StatusBadge status={gift.status} />}
            footerSlot={
              <div className="flex items-center justify-between text-xs text-[#777777]">
                <span>{gift.milestoneStamps} Stamps</span>
                <span>{gift.redeemedCount} claimed</span>
              </div>
            }
          />
        ))}
      </div>

      <DataTable
        columns={columns}
        rows={ADMIN_GIFTS}
        caption="Configured reward gifts"
      />

      <Modal
        isOpen={modalOpen}
        title="Configure Gift Milestone"
        subtitle="Preview form — changes are not saved without database integration"
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <ErrorMessage message={formError} />

          <FormInput
            id="gift-title"
            name="title"
            label="Gift Title"
            value={formValues.title}
            onChange={(e) =>
              setFormValues({ ...formValues, title: e.target.value })
            }
            placeholder="3 Purchases — GIFT"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormInput
              id="gift-stamps"
              name="milestoneStamps"
              label="Stamp Milestone"
              as="select"
              value={formValues.milestoneStamps}
              onChange={(e) =>
                setFormValues({
                  ...formValues,
                  milestoneStamps: e.target.value,
                })
              }
            >
              <option value="3">3 Stamps (GIFT)</option>
              <option value="6">6 Stamps (SUPER GIFT)</option>
              <option value="9">9 Stamps (PREMIUM GIFT)</option>
            </FormInput>

            <FormInput
              id="gift-prefix"
              name="voucherPrefix"
              label="Voucher Code"
              value={formValues.voucherPrefix}
              onChange={(e) =>
                setFormValues({
                  ...formValues,
                  voucherPrefix: e.target.value,
                })
              }
              placeholder="DG-GIFT-03"
            />
          </div>

          <FormInput
            id="gift-description"
            name="description"
            label="Description"
            as="textarea"
            rows={3}
            value={formValues.description}
            onChange={(e) =>
              setFormValues({ ...formValues, description: e.target.value })
            }
          />

          {feedback && (
            <p
              role="status"
              className="rounded-xl border border-[#D4AF37]/40 bg-[#FAF8F2] px-3.5 py-2.5 text-xs text-[#242424]"
            >
              {feedback}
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
