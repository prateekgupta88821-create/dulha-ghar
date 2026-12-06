import { useState } from 'react'
import { CheckSquare } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import AdminNoticeBanner from '../../components/admin/AdminNoticeBanner'
import StatusBadge from '../../components/admin/StatusBadge'
import ConfirmationModal from '../../components/common/ConfirmationModal'
import DataTable from '../../components/common/DataTable'
import ErrorMessage from '../../components/common/ErrorMessage'
import FormInput from '../../components/common/FormInput'
import { ADMIN_CUSTOMERS, ADMIN_PURCHASES } from '../../data/adminMockData'

export default function AdminVerifyPurchasePage() {
  const [customerId, setCustomerId] = useState(ADMIN_CUSTOMERS[0].id)
  const [receiptNumber, setReceiptNumber] = useState('')
  const [purchaseAmount, setPurchaseAmount] = useState('')
  const [stampsToIssue, setStampsToIssue] = useState('1')
  const [formError, setFormError] = useState('')
  const [formMessage, setFormMessage] = useState('')
  const [reviewRow, setReviewRow] = useState(null)

  const pendingPurchases = ADMIN_PURCHASES.filter(
    (p) => p.verificationStatus === 'Pending'
  )

  const handleSubmit = (event) => {
    event.preventDefault()
    setFormError('')
    setFormMessage('')

    if (!receiptNumber.trim() || !purchaseAmount.trim()) {
      setFormError('Enter both bill number and purchase amount.')
      return
    }

    setFormMessage(
      'UI preview only: Form validated. Connect Supabase RPC to verify bills and issue live Gift Club Passport stamps.'
    )
  }

  const columns = [
    {
      key: 'receiptNumber',
      header: 'Bill #',
      nowrap: true,
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-[#11121B]">
          {row.receiptNumber}
        </span>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      render: (row) => (
        <div>
          <p className="font-medium text-[#11121B]">{row.customerName}</p>
          <p className="font-mono text-xs text-[#777777]">{row.customerId}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      nowrap: true,
    },
    {
      key: 'stampsAwarded',
      header: 'Proposed Stamps',
      nowrap: true,
      render: (row) => `+${row.stampsAwarded}`,
    },
    {
      key: 'verificationStatus',
      header: 'Status',
      nowrap: true,
      render: (row) => <StatusBadge status={row.verificationStatus} />,
    },
    {
      key: 'action',
      header: 'Review',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <button
          type="button"
          onClick={() => setReviewRow(row)}
          className="rounded-full border border-[#D4AF37] bg-[#11121B] px-3.5 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
        >
          Review
        </button>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
          Verify Purchase &amp; Issue Stamps
        </h1>
        <p className="mt-1 text-sm text-[#777777]">
          Validate {BRAND_CONFIG.shopName} showroom bills and issue{' '}
          {BRAND_CONFIG.loyaltyCardName} stamps.
        </p>
      </div>

      <AdminNoticeBanner />

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="min-w-0 rounded-2xl border border-[#11121B]/10 bg-white p-6 shadow-2xs lg:col-span-5">
          <div className="flex items-center gap-2.5">
            <CheckSquare
              className="h-5 w-5 text-[#D4AF37]"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-[#11121B]">
              Counter Verification Form
            </h2>
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-4">
            <ErrorMessage message={formError} />

            <FormInput
              id="verify-customer"
              name="customerId"
              label="Customer"
              as="select"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              {ADMIN_CUSTOMERS.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.fullName} ({customer.id})
                </option>
              ))}
            </FormInput>

            <FormInput
              id="verify-receipt"
              name="receiptNumber"
              label="Showroom Bill Number"
              value={receiptNumber}
              onChange={(e) => setReceiptNumber(e.target.value)}
              placeholder="DG-8850"
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <FormInput
                id="verify-amount"
                name="purchaseAmount"
                label="Purchase Amount"
                value={purchaseAmount}
                onChange={(e) => setPurchaseAmount(e.target.value)}
                placeholder="₹9,500"
              />

              <FormInput
                id="verify-stamps"
                name="stampsToIssue"
                label="Stamps to Issue"
                type="number"
                min="1"
                max="9"
                value={stampsToIssue}
                onChange={(e) => setStampsToIssue(e.target.value)}
              />
            </div>

            {formMessage && (
              <p
                role="status"
                className="rounded-xl border border-[#D4AF37]/40 bg-[#FAF8F2] px-3.5 py-2.5 text-xs text-[#242424]"
              >
                {formMessage}
              </p>
            )}

            <button
              type="submit"
              className="w-full rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-2.5 text-sm font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
            >
              Preview Verification
            </button>
          </form>
        </section>

        <section className="min-w-0 space-y-4 lg:col-span-7">
          <div>
            <h2 className="text-base font-semibold text-[#11121B]">
              Pending Bill Queue
            </h2>
            <p className="text-xs text-[#777777]">
              Purchases awaiting showroom confirmation
            </p>
          </div>

          <DataTable
            columns={columns}
            rows={pendingPurchases}
            emptyMessage="No pending purchases in queue."
            caption="Pending purchase verification queue"
          />
        </section>
      </div>

      <ConfirmationModal
        isOpen={Boolean(reviewRow)}
        title={`Verify bill ${reviewRow?.receiptNumber ?? ''}?`}
        subtitle="Verification preview — no database update will occur"
        message={
          reviewRow
            ? `Customer ${reviewRow.customerName} (${reviewRow.customerId}) purchased ${reviewRow.items} for ${reviewRow.amount}. Proposed issuance: +${reviewRow.stampsAwarded} stamp(s).`
            : ''
        }
        confirmLabel="Preview Confirm"
        cancelLabel="Close"
        onConfirm={() => {
          setFormMessage(
            `UI preview only: Bill ${reviewRow?.receiptNumber} checked. Connect Supabase RPC to issue +${reviewRow?.stampsAwarded} stamp(s).`
          )
          setReviewRow(null)
        }}
        onClose={() => setReviewRow(null)}
      />
    </div>
  )
}
