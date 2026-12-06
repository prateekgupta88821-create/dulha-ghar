import { useCallback, useEffect, useMemo, useState } from 'react'
import { Eye, RefreshCw } from 'lucide-react'
import StatusBadge from '../../components/admin/StatusBadge'
import ConfirmationModal from '../../components/common/ConfirmationModal'
import DataTable from '../../components/common/DataTable'
import ErrorMessage from '../../components/common/ErrorMessage'
import Modal from '../../components/common/Modal'
import {
  fetchPurchasesWithDetails,
  reversePurchase,
  verifyPendingPurchase,
} from '../../services/purchaseVerificationService'
import { formatInr, MINIMUM_ELIGIBLE_BILL_INR } from '../../utils/purchaseValidation'

export default function AdminPurchasesPage() {
  const [statusFilter, setStatusFilter] = useState('All')
  const [purchases, setPurchases] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [selectedPurchase, setSelectedPurchase] = useState(null)
  const [verifyTarget, setVerifyTarget] = useState(null)
  const [reverseTarget, setReverseTarget] = useState(null)
  const [isActionLoading, setIsActionLoading] = useState(false)

  const loadPurchases = useCallback(async () => {
    setIsLoading(true)
    setErrorMessage('')
    try {
      const rows = await fetchPurchasesWithDetails({ limit: 100 })
      setPurchases(rows)
    } catch (err) {
      setErrorMessage(err.message)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    fetchPurchasesWithDetails({ limit: 100 })
      .then((rows) => {
        if (active) setPurchases(rows)
      })
      .catch((err) => {
        if (active) setErrorMessage(err.message)
      })
      .finally(() => {
        if (active) setIsLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const filteredPurchases = useMemo(
    () =>
      purchases.filter((item) =>
        statusFilter === 'All'
          ? true
          : item.status?.toLowerCase() === statusFilter.toLowerCase()
      ),
    [purchases, statusFilter]
  )

  const handleVerifyPending = async () => {
    if (!verifyTarget) return
    setIsActionLoading(true)
    setErrorMessage('')
    try {
      await verifyPendingPurchase({ purchaseId: verifyTarget.id })
      setVerifyTarget(null)
      await loadPurchases()
    } catch (err) {
      setVerifyTarget(null)
      setErrorMessage(err.message)
    } finally {
      setIsActionLoading(false)
    }
  }

  const handleRefundPurchase = async () => {
    if (!reverseTarget) return
    setIsActionLoading(true)
    setErrorMessage('')
    try {
      await reversePurchase({
        purchaseId: reverseTarget.id,
        newStatus: 'refunded',
        reason: 'Refunded from Admin Purchases register',
      })
      setReverseTarget(null)
      setSelectedPurchase(null)
      await loadPurchases()
    } catch (err) {
      setReverseTarget(null)
      setErrorMessage(err.message)
    } finally {
      setIsActionLoading(false)
    }
  }

  const formatDateTime = (value) => {
    if (!value) return '—'
    const parsed = new Date(value)
    if (Number.isNaN(parsed.getTime())) return '—'
    return parsed.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  const columns = [
    {
      key: 'bill_number',
      header: 'Bill #',
      nowrap: true,
      render: (row) => (
        <span className="font-mono text-xs font-semibold text-[#11121B]">
          {row.bill_number}
        </span>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (row) => (
        <div>
          <p className="font-medium text-[#11121B]">
            {row.customer?.full_name ?? 'Member'}
          </p>
          <p className="font-mono text-xs text-[#777777]">
            {row.customer?.member_code ?? row.customer_id}
          </p>
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Items Purchased',
      render: (row) => {
        const items = row.purchase_items ?? []
        if (items.length === 0) return '—'
        return items
          .map(
            (item) =>
              `${item.products?.name ?? 'Showroom Item'} × ${item.quantity}`
          )
          .join(', ')
      },
    },
    {
      key: 'purchased_at',
      header: 'Bill Date',
      nowrap: true,
      render: (row) => formatDateTime(row.purchased_at),
    },
    {
      key: 'total_amount',
      header: 'Net Eligible Amount',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <span className="font-semibold tabular-nums text-[#11121B]">
          {formatInr(row.total_amount)}
        </span>
      ),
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
          onClick={() => setSelectedPurchase(row)}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
        >
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
          Inspect
        </button>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            Purchases
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Live showroom purchase register and linked Gift Club Passport
            stamps.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Filter purchases"
          >
            {['All', 'Verified', 'Pending', 'Cancelled', 'Refunded'].map(
              (status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`rounded-full px-4 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] ${
                    statusFilter === status
                      ? 'border border-[#D4AF37] bg-[#11121B] text-[#D4AF37]'
                      : 'border border-[#11121B]/15 bg-white text-[#242424] hover:bg-[#FAF8F2]'
                  }`}
                >
                  {status}
                </button>
              )
            )}
          </div>

          <button
            type="button"
            onClick={loadPurchases}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/15 bg-white px-3.5 py-2 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      <ErrorMessage message={errorMessage} />

      <DataTable
        columns={columns}
        rows={filteredPurchases}
        emptyMessage={
          isLoading
            ? 'Loading showroom purchases...'
            : 'No purchases match the selected filter.'
        }
        caption="Showroom purchase history"
      />

      <Modal
        isOpen={Boolean(selectedPurchase)}
        title={`Bill ${selectedPurchase?.bill_number ?? ''}`}
        subtitle={`Bill Date: ${formatDateTime(selectedPurchase?.purchased_at)}`}
        onClose={() => setSelectedPurchase(null)}
      >
        {selectedPurchase && (
          <div className="space-y-4 text-sm">
            <dl className="space-y-2.5">
              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Customer</dt>
                <dd className="break-words font-medium text-[#11121B]">
                  {selectedPurchase.customer?.full_name ?? 'Member'} (
                  {selectedPurchase.customer?.member_code ?? ''})
                </dd>
              </div>

              <div className="rounded-xl bg-[#FAF8F2] p-3">
                <dt className="text-xs text-[#777777]">Verified Line Items</dt>
                <dd className="mt-1.5 space-y-1 text-xs text-[#11121B]">
                  {(selectedPurchase.purchase_items ?? []).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2"
                    >
                      <span>
                        {item.products?.name ?? 'Item'} × {item.quantity} @{' '}
                        {formatInr(item.unit_price)}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatInr(item.line_total)}
                      </span>
                    </div>
                  ))}
                </dd>
              </div>

              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Subtotal / Discount</dt>
                <dd className="tabular-nums text-[#11121B]">
                  {formatInr(selectedPurchase.subtotal_amount)} −{' '}
                  {formatInr(selectedPurchase.discount_amount)}
                </dd>
              </div>

              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Final Eligible Amount</dt>
                <dd className="font-semibold tabular-nums text-[#11121B]">
                  {formatInr(selectedPurchase.total_amount)} (
                  {String(selectedPurchase.payment_method ?? '').toUpperCase()})
                </dd>
              </div>

              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Verified By &amp; Timestamp</dt>
                <dd className="text-xs text-[#11121B]">
                  {selectedPurchase.verifier?.full_name ?? '—'} ·{' '}
                  {formatDateTime(selectedPurchase.verified_at)}
                </dd>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-[#777777]">
                  Linked Stamp:{' '}
                  {selectedPurchase.stamp
                    ? `${selectedPurchase.stamp.status} (${String(selectedPurchase.stamp.id).slice(0, 8).toUpperCase()})`
                    : 'None'}
                </span>
                <StatusBadge status={selectedPurchase.status} />
              </div>
            </dl>

            <div className="flex flex-wrap justify-end gap-2 border-t border-[#11121B]/10 pt-3">
              {selectedPurchase.status === 'pending' && (
                <button
                  type="button"
                  onClick={() => setVerifyTarget(selectedPurchase)}
                  className="rounded-full border border-[#D4AF37] bg-[#11121B] px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
                >
                  Verify &amp; Issue Stamp
                </button>
              )}
              {(selectedPurchase.status === 'verified' ||
                selectedPurchase.status === 'pending') && (
                <button
                  type="button"
                  onClick={() => setReverseTarget(selectedPurchase)}
                  className="rounded-full border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-800 hover:bg-red-100"
                >
                  Refund &amp; Void Stamp
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmationModal
        isOpen={Boolean(verifyTarget)}
        title={`Verify pending bill ${verifyTarget?.bill_number ?? ''}?`}
        subtitle="Server verification check"
        message={
          verifyTarget
            ? `Verify bill ${verifyTarget.bill_number} (${formatInr(verifyTarget.total_amount)})? ${
                Number(verifyTarget.total_amount) >= MINIMUM_ELIGIBLE_BILL_INR
                  ? '+1 stamp will be issued if eligible.'
                  : 'Below ₹1,000.00 so no stamp will be issued.'
              }`
            : ''
        }
        confirmLabel="Confirm Verify"
        isLoading={isActionLoading}
        onConfirm={handleVerifyPending}
        onClose={() => !isActionLoading && setVerifyTarget(null)}
      />

      <ConfirmationModal
        isOpen={Boolean(reverseTarget)}
        variant="danger"
        title={`Refund bill ${reverseTarget?.bill_number ?? ''}?`}
        subtitle="Audit-logged stamp reversal"
        message={`Refund bill ${reverseTarget?.bill_number ?? ''}? Inventory will be restored and any active stamp from this bill will be voided automatically.`}
        confirmLabel="Confirm Refund"
        isLoading={isActionLoading}
        onConfirm={handleRefundPurchase}
        onClose={() => !isActionLoading && setReverseTarget(null)}
      />
    </div>
  )
}
