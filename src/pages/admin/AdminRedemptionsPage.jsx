import { useEffect, useState } from 'react'
import { CheckCircle2, QrCode, RefreshCw, ShieldCheck, XCircle } from 'lucide-react'
import { BRAND_CONFIG } from '../../config/brand'
import QrScannerModal from '../../components/admin/QrScannerModal'
import StatusBadge from '../../components/admin/StatusBadge'
import DataTable from '../../components/common/DataTable'
import ErrorMessage from '../../components/common/ErrorMessage'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import Modal from '../../components/common/Modal'
import { formatDisplayDate } from '../../services/customerLoyaltyService'
import {
  approvePendingRedemption,
  fetchRedemptionRequests,
} from '../../services/redemptionService'
import {
  cancelPendingRedemption,
  confirmRedemptionByQr,
  validateRedemptionQr,
} from '../../services/qrService'

const STATUS_FILTERS = ['All', 'Pending Pickup', 'Redeemed', 'Cancelled']

export default function AdminRedemptionsPage() {
  const [redemptions, setRedemptions] = useState([])
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedRedemption, setSelectedRedemption] = useState(null)
  const [handoverNotes, setHandoverNotes] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isApproving, setIsApproving] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionSuccess, setActionSuccess] = useState('')

  const [qrScannerOpen, setQrScannerOpen] = useState(false)
  const [scannedPreview, setScannedPreview] = useState(null)
  const [scannedPayload, setScannedPayload] = useState('')
  const [qrNotes, setQrNotes] = useState('')
  const [qrConfirmError, setQrConfirmError] = useState('')
  const [isConfirmingQr, setIsConfirmingQr] = useState(false)

  useEffect(() => {
    let isMounted = true

    fetchRedemptionRequests()
      .then((rows) => {
        if (isMounted) {
          setRedemptions(rows)
          setErrorMessage('')
        }
      })
      .catch((err) => {
        if (isMounted) {
          setErrorMessage(
            err?.message || 'Unable to load redemption requests.'
          )
        }
      })
      .finally(() => {
        if (isMounted) {
          setIsLoading(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [])

  const reloadRedemptions = async () => {
    setIsRefreshing(true)
    setErrorMessage('')
    try {
      const rows = await fetchRedemptionRequests()
      setRedemptions(rows)
    } catch (err) {
      setErrorMessage(err?.message || 'Unable to refresh redemption requests.')
    } finally {
      setIsRefreshing(false)
      setIsLoading(false)
    }
  }

  const openDetails = (row) => {
    setActionError('')
    setHandoverNotes(row.rawStatus === 'pending' ? '' : row.notes || '')
    setSelectedRedemption(row)
  }

  const closeDetails = () => {
    if (isApproving) {
      return
    }
    setSelectedRedemption(null)
    setHandoverNotes('')
    setActionError('')
  }

  const handleAuthorizeHandover = async (event) => {
    event.preventDefault()
    if (!selectedRedemption?.customerRewardId || isApproving) {
      return
    }

    setIsApproving(true)
    setActionError('')
    setActionSuccess('')

    try {
      await approvePendingRedemption({
        customerRewardId: selectedRedemption.customerRewardId,
        notes: handoverNotes,
      })
      setActionSuccess(
        `Authorized ${selectedRedemption.giftTitle} (${selectedRedemption.voucherCode}) for ${selectedRedemption.customerName}.`
      )
      setSelectedRedemption(null)
      setHandoverNotes('')
      await reloadRedemptions()
    } catch (err) {
      setActionError(
        err?.message || 'Unable to authorize this redemption request.'
      )
    } finally {
      setIsApproving(false)
    }
  }

  const handleCancelRowRequest = async () => {
    if (!selectedRedemption?.id || isApproving) {
      return
    }

    setIsApproving(true)
    setActionError('')
    setActionSuccess('')

    try {
      await cancelPendingRedemption({
        redemptionId: selectedRedemption.id,
        reason: handoverNotes || 'Cancelled by showroom staff',
      })
      setActionSuccess(
        `Cancelled pending claim for ${selectedRedemption.customerName} (${selectedRedemption.voucherCode}).`
      )
      setSelectedRedemption(null)
      setHandoverNotes('')
      await reloadRedemptions()
    } catch (err) {
      setActionError(err?.message || 'Unable to cancel this claim request.')
    } finally {
      setIsApproving(false)
    }
  }

  const handleRedemptionQrScan = async (rawPayload) => {
    const validated = await validateRedemptionQr({ qrPayload: rawPayload })
    setScannedPayload(rawPayload)
    setScannedPreview(validated)
    setQrNotes('')
    setQrConfirmError('')
    setQrScannerOpen(false)
  }

  const handleConfirmQrHandover = async (event) => {
    event.preventDefault()
    if (!scannedPayload || isConfirmingQr) {
      return
    }

    setIsConfirmingQr(true)
    setQrConfirmError('')
    setActionSuccess('')

    try {
      const completed = await confirmRedemptionByQr({
        qrPayload: scannedPayload,
        notes: qrNotes,
      })
      setActionSuccess(
        `QR Redemption completed: ${completed.giftTitle} (${completed.redemptionRef}) handed over to ${completed.customerName}.`
      )
      setScannedPreview(null)
      setScannedPayload('')
      setQrNotes('')
      await reloadRedemptions()
    } catch (err) {
      setQrConfirmError(
        err?.message || 'Unable to confirm QR redemption handover.'
      )
    } finally {
      setIsConfirmingQr(false)
    }
  }

  const handleCancelScannedQr = async () => {
    if (!scannedPreview?.redemptionId || isConfirmingQr) {
      return
    }

    setIsConfirmingQr(true)
    setQrConfirmError('')
    setActionSuccess('')

    try {
      await cancelPendingRedemption({
        redemptionId: scannedPreview.redemptionId,
        reason: qrNotes || 'Cancelled at showroom counter',
      })
      setActionSuccess(
        `Cancelled pending QR claim ${scannedPreview.redemptionRef} for ${scannedPreview.customerName}.`
      )
      setScannedPreview(null)
      setScannedPayload('')
      setQrNotes('')
      await reloadRedemptions()
    } catch (err) {
      setQrConfirmError(
        err?.message || 'Unable to cancel this redemption request.'
      )
    } finally {
      setIsConfirmingQr(false)
    }
  }

  const filteredRedemptions = redemptions.filter((item) =>
    statusFilter === 'All' ? true : item.status === statusFilter
  )

  const pendingCount = redemptions.filter(
    (item) => item.status === 'Pending Pickup'
  ).length

  const columns = [
    {
      key: 'voucherCode',
      header: 'Voucher / Ref',
      nowrap: true,
      render: (row) => (
        <div>
          <span className="font-mono text-xs font-semibold text-[#11121B]">
            {row.voucherCode}
          </span>
          <p className="font-mono text-[11px] text-[#777777]">
            {row.redemptionRef}
          </p>
        </div>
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
    { key: 'giftTitle', header: 'Gift Claimed' },
    {
      key: 'stampsUsed',
      header: 'Stamps',
      nowrap: true,
      render: (row) => `${row.stampsUsed} Stamps`,
    },
    { key: 'date', header: 'Date', nowrap: true },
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
          onClick={() => openDetails(row)}
          className="rounded-full border border-[#11121B]/20 bg-white px-3.5 py-2 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
        >
          {row.status === 'Pending Pickup' ? 'Review & Authorize' : 'Details'}
        </button>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            Gift Redemptions
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Scan customer gift QR codes, verify eligibility, and authorize
            showroom handovers ({pendingCount} pending pickup).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setQrScannerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37] bg-[#11121B] px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E2030]"
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            Scan Redemption QR
          </button>

          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Filter redemptions"
          >
            {STATUS_FILTERS.map((status) => (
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
            ))}
          </div>

          <button
            type="button"
            onClick={reloadRedemptions}
            disabled={isRefreshing || isLoading}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/15 bg-white px-3.5 py-2 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      {actionSuccess && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>{actionSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionSuccess('')}
            className="text-xs font-semibold underline-offset-2 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMessage && (
        <ErrorMessage
          title="Could not load redemption requests"
          message={errorMessage}
          onRetry={reloadRedemptions}
          retryLabel="Retry"
        />
      )}

      {isLoading ? (
        <LoadingSpinner size="lg" label="Loading gift redemptions..." centered />
      ) : (
        <DataTable
          columns={columns}
          rows={filteredRedemptions}
          emptyTitle="No redemption requests"
          emptyMessage="Customer gift claim requests and authorized showroom handovers will appear here."
          caption="Customer gift redemptions"
        />
      )}

      {/* Row Details / Handover Modal */}
      <Modal
        isOpen={Boolean(selectedRedemption)}
        title="Redemption Details"
        subtitle={`Voucher ${selectedRedemption?.voucherCode ?? ''}`}
        onClose={closeDetails}
      >
        {selectedRedemption && (
          <form onSubmit={handleAuthorizeHandover} className="space-y-4 text-sm">
            <dl className="space-y-2.5">
              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Member</dt>
                <dd className="break-words font-medium text-[#11121B]">
                  {selectedRedemption.customerName} (
                  {selectedRedemption.customerId})
                </dd>
              </div>
              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Gift</dt>
                <dd className="break-words font-medium text-[#11121B]">
                  {selectedRedemption.giftTitle}
                </dd>
              </div>
              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Redemption Reference</dt>
                <dd className="break-all font-mono text-xs font-medium text-[#11121B]">
                  {selectedRedemption.redemptionRef}
                </dd>
              </div>
              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Milestone Used</dt>
                <dd className="font-medium text-[#11121B]">
                  {selectedRedemption.stampsUsed} Stamps
                </dd>
              </div>
              <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-[#777777]">Customer / Showroom Note</dt>
                <dd className="break-words font-medium text-[#11121B]">
                  {selectedRedemption.notes}
                </dd>
              </div>
            </dl>

            {selectedRedemption.rawStatus === 'pending' && (
              <div>
                <label
                  htmlFor="handover-notes"
                  className="block text-xs font-semibold uppercase tracking-wider text-[#11121B]"
                >
                  Showroom Handover / Cancellation Note (Optional)
                </label>
                <textarea
                  id="handover-notes"
                  rows={2}
                  maxLength={240}
                  value={handoverNotes}
                  onChange={(e) => setHandoverNotes(e.target.value)}
                  disabled={isApproving}
                  placeholder="e.g., Handed over at main showroom desk"
                  className="mt-1.5 w-full rounded-xl border border-[#11121B]/15 bg-white px-3 py-2 text-sm text-[#11121B] focus:border-[#D4AF37] focus:outline-none"
                />
              </div>
            )}

            {actionError && (
              <ErrorMessage
                title="Action failed"
                message={actionError}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#11121B]/10 pt-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#777777]">
                  Date: {selectedRedemption.date}
                </span>
                <StatusBadge status={selectedRedemption.status} />
              </div>

              {selectedRedemption.rawStatus === 'pending' && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleCancelRowRequest}
                    disabled={isApproving}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Cancel Request
                  </button>
                  <button
                    type="submit"
                    disabled={isApproving}
                    className="inline-flex items-center gap-2 rounded-full bg-[#11121B] px-4 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E2030] disabled:opacity-60"
                  >
                    {isApproving ? (
                      <>
                        <LoadingSpinner size="sm" />
                        Authorizing...
                      </>
                    ) : (
                      'Authorize & Mark Redeemed'
                    )}
                  </button>
                </div>
              )}
            </div>
          </form>
        )}
      </Modal>

      {/* QR Scanner Modal */}
      <QrScannerModal
        isOpen={qrScannerOpen}
        title="Scan Gift Redemption QR"
        subtitle="Scan customer's pending reward QR for server verification"
        placeholder="STYLESTAMP:REDEEM:DGR-... or DGR-..."
        submitLabel="Validate QR"
        onScan={handleRedemptionQrScan}
        onClose={() => setQrScannerOpen(false)}
      />

      {/* Scanned QR Staff Handover Approval Modal */}
      <Modal
        isOpen={Boolean(scannedPreview)}
        title="Verify & Confirm QR Handover"
        subtitle={
          scannedPreview
            ? `Ref ${scannedPreview.redemptionRef} • Voucher ${scannedPreview.voucherCode}`
            : ''
        }
        onClose={() => {
          if (!isConfirmingQr) {
            setScannedPreview(null)
            setScannedPayload('')
            setQrConfirmError('')
          }
        }}
      >
        {scannedPreview && (
          <form onSubmit={handleConfirmQrHandover} className="space-y-4 text-sm">
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <ShieldCheck
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <span>
                <strong>Server Verified:</strong> Customer ownership, milestone
                eligibility ({scannedPreview.totalValidStamps}/
                {scannedPreview.milestoneStamps} stamps), inventory (
                {scannedPreview.stockQuantity} in stock), and QR validity are
                confirmed.
              </span>
            </div>

            <div className="flex items-start gap-4 rounded-2xl border border-[#D4AF37]/40 bg-[#FAF8F2] p-4">
              {scannedPreview.giftImageUrl ? (
                <img
                  src={scannedPreview.giftImageUrl}
                  alt={scannedPreview.giftTitle}
                  className="h-16 w-16 shrink-0 rounded-xl border border-[#D4AF37]/50 object-cover"
                />
              ) : null}
              <div className="min-w-0">
                <h3 className="font-display text-lg font-semibold text-[#11121B]">
                  {scannedPreview.giftTitle}
                </h3>
                <p className="mt-0.5 text-xs text-[#777777]">
                  {scannedPreview.giftDescription}
                </p>
                <p className="mt-2 text-xs font-medium text-[#11121B]">
                  Customer: {scannedPreview.customerName} (
                  <span className="font-mono">
                    {scannedPreview.customerMemberCode}
                  </span>
                  )
                </p>
                {scannedPreview.qrExpiresAt && (
                  <p className="mt-0.5 text-[11px] text-[#777777]">
                    QR Valid Until: {formatDisplayDate(scannedPreview.qrExpiresAt)}
                  </p>
                )}
              </div>
            </div>

            <div>
              <label
                htmlFor="qr-handover-notes"
                className="block text-xs font-semibold uppercase tracking-wider text-[#11121B]"
              >
                Staff Handover Note (Optional)
              </label>
              <textarea
                id="qr-handover-notes"
                rows={2}
                maxLength={240}
                value={qrNotes}
                onChange={(e) => setQrNotes(e.target.value)}
                disabled={isConfirmingQr}
                placeholder="e.g., Gift box handed over after ID check"
                className="mt-1.5 w-full rounded-xl border border-[#11121B]/15 bg-white px-3 py-2 text-sm text-[#11121B] focus:border-[#D4AF37] focus:outline-none"
              />
            </div>

            {qrConfirmError && (
              <ErrorMessage
                title="Unable to complete QR redemption"
                message={qrConfirmError}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#11121B]/10 pt-3">
              <button
                type="button"
                onClick={handleCancelScannedQr}
                disabled={isConfirmingQr}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                Cancel Request
              </button>

              <button
                type="submit"
                disabled={isConfirmingQr}
                className="inline-flex items-center gap-2 rounded-full bg-[#11121B] px-5 py-2 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E2030] disabled:opacity-60"
              >
                {isConfirmingQr ? (
                  <>
                    <LoadingSpinner size="sm" />
                    Completing Handover...
                  </>
                ) : (
                  'Confirm & Complete Handover'
                )}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
