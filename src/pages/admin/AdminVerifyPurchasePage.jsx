import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Award,
  CheckCircle2,
  CheckSquare,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import QrScannerModal from '../../components/admin/QrScannerModal'
import StatusBadge from '../../components/admin/StatusBadge'
import { lookupCustomerByQr } from '../../services/qrService'
import ConfirmationModal from '../../components/common/ConfirmationModal'
import DataTable from '../../components/common/DataTable'
import ErrorMessage from '../../components/common/ErrorMessage'
import FormInput from '../../components/common/FormInput'
import LoadingSpinner from '../../components/common/LoadingSpinner'
import { BRAND_CONFIG } from '../../config/brand'
import { useAuth } from '../../hooks/useAuth'
import {
  fetchActiveProducts,
  fetchCustomerLoyaltySnapshot,
  fetchPurchasesWithDetails,
  reversePurchase,
  searchActiveCustomers,
  verifyAndRecordPurchase,
  verifyPendingPurchase,
} from '../../services/purchaseVerificationService'
import {
  ALLOWED_PAYMENT_METHODS,
  MINIMUM_ELIGIBLE_BILL_INR,
  calculateBillPreview,
  formatInr,
  validatePurchaseVerificationForm,
} from '../../utils/purchaseValidation'

const EMPTY_SNAPSHOT = { activeStamps: 0, unlockedRewards: [] }

function getTodayDateString() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function createLineKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  return `line-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

function buildLineItem(product) {
  return {
    lineKey: createLineKey(),
    productId: product?.id ?? '',
    quantity: 1,
    unitPrice: product ? String(product.price) : '',
  }
}

export default function AdminVerifyPurchasePage() {
  const { profile } = useAuth()

  const [customerSearch, setCustomerSearch] = useState('')
  const [customers, setCustomers] = useState([])
  const [isSearchingCustomers, setIsSearchingCustomers] = useState(true)
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [customerSnapshot, setCustomerSnapshot] = useState({
    activeStamps: 0,
    unlockedRewards: [],
  })

  const [products, setProducts] = useState([])
  const [isLoadingProducts, setIsLoadingProducts] = useState(true)

  const [billNumber, setBillNumber] = useState('')
  const [billDate, setBillDate] = useState(getTodayDateString)
  const [paymentMethod, setPaymentMethod] = useState('upi')
  const [lineItems, setLineItems] = useState([])
  const [discountAmount, setDiscountAmount] = useState('0')
  const [notes, setNotes] = useState('')

  const [purchases, setPurchases] = useState([])
  const [isLoadingPurchases, setIsLoadingPurchases] = useState(true)

  const [fieldErrors, setFieldErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [confirmationData, setConfirmationData] = useState(null)

  const [confirmVerifyModalOpen, setConfirmVerifyModalOpen] = useState(false)
  const [pendingActionRow, setPendingActionRow] = useState(null)
  const [reversalTarget, setReversalTarget] = useState(null)
  const [customerScannerOpen, setCustomerScannerOpen] = useState(false)
  const [qrVerifiedMemberCode, setQrVerifiedMemberCode] = useState('')
  const [reversalStatus, setReversalStatus] = useState('refunded')
  const [reversalReason, setReversalReason] = useState('')
  const [isQueueActionLoading, setIsQueueActionLoading] = useState(false)

  const productMap = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products]
  )

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) ?? null,
    [customers, selectedCustomerId]
  )

  const loadInitialCatalogAndQueue = useCallback(async () => {
    setIsLoadingProducts(true)
    setIsLoadingPurchases(true)
    try {
      const [activeProducts, recentPurchases] = await Promise.all([
        fetchActiveProducts(),
        fetchPurchasesWithDetails({ limit: 25 }),
      ])
      setProducts(activeProducts)
      setPurchases(recentPurchases)
      setLineItems((prev) => {
        if (prev.length > 0) return prev
        return activeProducts.length > 0 ? [buildLineItem(activeProducts[0])] : []
      })
    } catch (err) {
      setFormError(err.message)
    } finally {
      setIsLoadingProducts(false)
      setIsLoadingPurchases(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([
      fetchActiveProducts(),
      fetchPurchasesWithDetails({ limit: 25 }),
    ])
      .then(([activeProducts, recentPurchases]) => {
        if (!active) return
        setProducts(activeProducts)
        setPurchases(recentPurchases)
        setLineItems((prev) => {
          if (prev.length > 0) return prev
          return activeProducts.length > 0 ? [buildLineItem(activeProducts[0])] : []
        })
      })
      .catch((err) => {
        if (active) setFormError(err.message)
      })
      .finally(() => {
        if (active) {
          setIsLoadingProducts(false)
          setIsLoadingPurchases(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    const timer = setTimeout(async () => {
      setIsSearchingCustomers(true)
      try {
        const list = await searchActiveCustomers({ query: customerSearch })
        if (!active) return
        setCustomers(list)
        setSelectedCustomerId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev
          return list[0]?.id ?? ''
        })
      } catch (err) {
        if (active) setFormError(err.message)
      } finally {
        if (active) setIsSearchingCustomers(false)
      }
    }, 200)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [customerSearch])

  useEffect(() => {
    let active = true
    if (!selectedCustomerId) {
      return undefined
    }

    fetchCustomerLoyaltySnapshot({ customerId: selectedCustomerId })
      .then((snapshot) => {
        if (active) setCustomerSnapshot(snapshot)
      })
      .catch(() => {
        if (active) setCustomerSnapshot(EMPTY_SNAPSHOT)
      })

    return () => {
      active = false
    }
  }, [selectedCustomerId])

  const displayedSnapshot = selectedCustomerId ? customerSnapshot : EMPTY_SNAPSHOT

  const livePreview = useMemo(() => {
    const authoritativeLines = lineItems.map((line) => {
      const catalogProduct = productMap.get(line.productId)
      return {
        quantity: line.quantity,
        unitPrice: catalogProduct ? catalogProduct.price : line.unitPrice,
      }
    })
    return calculateBillPreview({
      items: authoritativeLines,
      discountAmount,
    })
  }, [lineItems, productMap, discountAmount])

  const handleProductSelect = (lineKey, productId) => {
    const product = productMap.get(productId)
    setLineItems((prev) =>
      prev.map((item) =>
        item.lineKey === lineKey
          ? {
              ...item,
              productId,
              unitPrice: product ? String(product.price) : '',
            }
          : item
      )
    )
    setFieldErrors((prev) => ({ ...prev, items: undefined }))
  }

  const handleLineChange = (lineKey, field, value) => {
    setLineItems((prev) =>
      prev.map((item) =>
        item.lineKey === lineKey ? { ...item, [field]: value } : item
      )
    )
    setFieldErrors((prev) => ({ ...prev, items: undefined, finalAmount: undefined }))
  }

  const handleAddLineItem = () => {
    const firstProduct = products[0] ?? null
    setLineItems((prev) => [...prev, buildLineItem(firstProduct)])
  }

  const handleRemoveLineItem = (lineKey) => {
    setLineItems((prev) => prev.filter((item) => item.lineKey !== lineKey))
  }

  const buildBillTimestampIso = (dateStr) => {
    const today = getTodayDateString()
    if (!dateStr || dateStr === today) {
      return new Date().toISOString()
    }
    const parsed = new Date(`${dateStr}T12:00:00`)
    if (Number.isNaN(parsed.getTime())) {
      return new Date().toISOString()
    }
    return parsed.toISOString()
  }

  const handlePreSubmit = (event) => {
    event.preventDefault()
    setFormError('')
    setConfirmationData(null)

    const result = validatePurchaseVerificationForm({
      customerId: selectedCustomerId,
      customerIsActive: selectedCustomer?.is_active ?? false,
      billNumber,
      billDate,
      paymentMethod,
      items: lineItems,
      discountAmount,
    })

    setFieldErrors(result.errors)
    if (!result.isValid) {
      setFormError(Object.values(result.errors)[0])
      return
    }

    const stockQtyByProduct = new Map()
    for (const line of lineItems) {
      const nextQty = (stockQtyByProduct.get(line.productId) ?? 0) + Number(line.quantity)
      stockQtyByProduct.set(line.productId, nextQty)
    }
    for (const [prodId, totalQty] of stockQtyByProduct.entries()) {
      const catalogProduct = productMap.get(prodId)
      if (catalogProduct && totalQty > catalogProduct.stock_quantity) {
        const msg = `Insufficient showroom stock for "${catalogProduct.name}" (available: ${catalogProduct.stock_quantity}, requested: ${totalQty}).`
        setFieldErrors({ items: msg })
        setFormError(msg)
        return
      }
    }

    setConfirmVerifyModalOpen(true)
  }

  const handleExecuteVerification = async () => {
    setIsSubmitting(true)
    setFormError('')
    setConfirmationData(null)

    try {
      const confirmation = await verifyAndRecordPurchase({
        customerId: selectedCustomerId,
        billNumber,
        billDate: buildBillTimestampIso(billDate),
        paymentMethod,
        items: lineItems,
        discountAmount,
        clientFinalAmount: livePreview.finalAmount,
        notes,
      })

      setConfirmationData(confirmation)
      setConfirmVerifyModalOpen(false)
      setBillNumber('')
      setDiscountAmount('0')
      setNotes('')
      if (products.length > 0) {
        setLineItems([buildLineItem(products[0])])
      }

      const [snapshot, updatedCatalog, updatedPurchases] = await Promise.all([
        fetchCustomerLoyaltySnapshot({ customerId: selectedCustomerId }),
        fetchActiveProducts(),
        fetchPurchasesWithDetails({ limit: 25 }),
      ])
      setCustomerSnapshot(snapshot)
      setProducts(updatedCatalog)
      setPurchases(updatedPurchases)
    } catch (err) {
      setConfirmVerifyModalOpen(false)
      setFormError(err.message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleVerifyQueuedBill = async () => {
    if (!pendingActionRow) return
    setIsQueueActionLoading(true)
    setFormError('')
    setConfirmationData(null)

    try {
      const result = await verifyPendingPurchase({ purchaseId: pendingActionRow.id })
      setPendingActionRow(null)
      setConfirmationData({
        ...result,
        customer_name: pendingActionRow.customer?.full_name ?? 'Customer',
        member_code: pendingActionRow.customer?.member_code ?? '',
      })
      const updatedPurchases = await fetchPurchasesWithDetails({ limit: 25 })
      setPurchases(updatedPurchases)
    } catch (err) {
      setPendingActionRow(null)
      setFormError(err.message)
    } finally {
      setIsQueueActionLoading(false)
    }
  }

  const handleReverseQueuedBill = async () => {
    if (!reversalTarget) return
    setIsQueueActionLoading(true)
    setFormError('')

    try {
      await reversePurchase({
        purchaseId: reversalTarget.id,
        newStatus: reversalStatus,
        reason: reversalReason || `Marked ${reversalStatus} at counter`,
      })
      setReversalTarget(null)
      setReversalReason('')
      const [updatedPurchases, updatedCatalog] = await Promise.all([
        fetchPurchasesWithDetails({ limit: 25 }),
        fetchActiveProducts(),
      ])
      setPurchases(updatedPurchases)
      setProducts(updatedCatalog)
      if (selectedCustomerId) {
        const snapshot = await fetchCustomerLoyaltySnapshot({
          customerId: selectedCustomerId,
        })
        setCustomerSnapshot(snapshot)
      }
    } catch (err) {
      setReversalTarget(null)
      setFormError(err.message)
    } finally {
      setIsQueueActionLoading(false)
    }
  }

  const handleCustomerQrScan = async (scannedPayload) => {
    const lookedUp = await lookupCustomerByQr({ qrPayload: scannedPayload })
    const customerRecord = {
      id: lookedUp.customerId,
      member_code: lookedUp.memberCode,
      full_name: lookedUp.fullName,
      mobile_number: lookedUp.mobileNumber,
      email: lookedUp.email,
    }

    setCustomers((prev) => {
      const filtered = prev.filter((item) => item.id !== customerRecord.id)
      return [customerRecord, ...filtered]
    })
    setSelectedCustomerId(customerRecord.id)
    setQrVerifiedMemberCode(customerRecord.member_code)
    setFieldErrors((prev) => ({ ...prev, customerId: undefined }))
    setCustomerScannerOpen(false)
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
      key: 'total_amount',
      header: 'Eligible Total',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <span className="font-semibold tabular-nums text-[#11121B]">
          {formatInr(row.total_amount)}
        </span>
      ),
    },
    {
      key: 'stamp',
      header: 'Stamp',
      nowrap: true,
      render: (row) => {
        if (!row.stamp) {
          return <span className="text-xs text-[#777777]">None</span>
        }
        return (
          <StatusBadge
            status={row.stamp.status === 'active' ? '+1 Active' : 'Voided'}
          />
        )
      },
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
        <div className="flex justify-end gap-2">
          {row.status === 'pending' && (
            <button
              type="button"
              onClick={() => setPendingActionRow(row)}
              className="rounded-full border border-[#D4AF37] bg-[#11121B] px-3 py-1.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#1d1f2e]"
            >
              Verify
            </button>
          )}
          {(row.status === 'verified' || row.status === 'pending') && (
            <button
              type="button"
              onClick={() => {
                setReversalTarget(row)
                setReversalStatus('refunded')
              }}
              className="rounded-full border border-[#11121B]/20 bg-white px-3 py-1.5 text-xs font-medium text-[#242424] hover:bg-[#FAF8F2]"
            >
              Refund / Cancel
            </button>
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-[#11121B]">
            Verify Purchase &amp; Issue Stamps
          </h1>
          <p className="mt-1 text-sm text-[#777777]">
            Atomically validate {BRAND_CONFIG.shopName} showroom bills on the
            server and issue 1 {BRAND_CONFIG.loyaltyCardName} stamp for
            qualifying bills ({formatInr(MINIMUM_ELIGIBLE_BILL_INR)}+).
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/50 bg-white px-3.5 py-2 text-xs text-[#242424]">
          <ShieldCheck className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
          <span>
            Verified by{' '}
            <strong className="text-[#11121B]">
              {profile?.full_name ?? 'Showroom Staff'}
            </strong>{' '}
            ({profile?.role ?? 'staff'})
          </span>
        </div>
      </div>

      {confirmationData && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-300 bg-emerald-50/90 p-5 text-sm text-emerald-950"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold text-emerald-950">
                  Bill {confirmationData.bill_number} verified &amp;{' '}
                  {confirmationData.stamp_issued
                    ? '+1 Gift Club stamp issued'
                    : 'saved (below ₹1,000 stamp threshold)'}
                </p>
                <p className="mt-1 text-xs text-emerald-900">
                  Customer: {confirmationData.customer_name} (
                  {confirmationData.member_code}) · Server-verified total:{' '}
                  <strong>{formatInr(confirmationData.final_amount)}</strong> ·
                  Active stamps: <strong>{confirmationData.active_stamps}</strong>
                  {confirmationData.stamp_id
                    ? ` · Stamp Ref: ${String(confirmationData.stamp_id).slice(0, 8).toUpperCase()}`
                    : ''}
                </p>
                {confirmationData.client_amount_overridden && (
                  <p className="mt-1 text-xs font-medium text-amber-900">
                    Note: Server recalculated total from catalog prices and
                    overrode the browser preview amount.
                  </p>
                )}
              </div>
            </div>

            {Array.isArray(confirmationData.unlocked_rewards) &&
              confirmationData.unlocked_rewards.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {confirmationData.unlocked_rewards.map((reward) => (
                    <span
                      key={reward.customer_reward_id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37] bg-[#11121B] px-3 py-1 text-xs font-semibold text-[#D4AF37]"
                    >
                      <Award className="h-3.5 w-3.5" aria-hidden="true" />
                      {reward.milestone_stamps}-Stamp {reward.tier_code}:{' '}
                      {reward.voucher_code}
                    </span>
                  ))}
                </div>
              )}
          </div>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-12">
        <section className="min-w-0 rounded-2xl border border-[#11121B]/10 bg-white p-6 shadow-2xs xl:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <CheckSquare
                className="h-5 w-5 text-[#D4AF37]"
                aria-hidden="true"
              />
              <h2 className="text-base font-semibold text-[#11121B]">
                Counter Purchase Verification
              </h2>
            </div>
            <span className="rounded-full bg-[#FAF8F2] px-2.5 py-1 text-[11px] font-medium text-[#777777]">
              Server-Calculated Totals
            </span>
          </div>

          <form onSubmit={handlePreSubmit} noValidate className="mt-5 space-y-5">
            <ErrorMessage message={formError} />

            {/* Customer Lookup */}
            <div className="space-y-3 rounded-2xl border border-[#11121B]/10 bg-[#FAF8F2]/70 p-4">
              <div className="flex flex-wrap items-end gap-2">
                <div className="relative min-w-0 flex-1">
                  <FormInput
                    id="customer-lookup-query"
                    name="customerSearch"
                    label="Customer Lookup (Name, Member Code, Mobile, or Email)"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Search DG-2026-... or mobile number"
                    className="pl-9"
                  />
                  <Search
                    className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 text-[#777777]"
                    aria-hidden="true"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setCustomerScannerOpen(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#D4AF37] bg-[#11121B] px-3.5 py-2.5 text-xs font-semibold text-[#D4AF37] hover:bg-[#1E2030]"
                >
                  <QrCode className="h-4 w-4" aria-hidden="true" />
                  Scan Customer QR
                </button>
              </div>

              <FormInput
                id="verify-customer"
                name="customerId"
                label="Selected Active Customer"
                as="select"
                value={selectedCustomerId}
                onChange={(e) => {
                  setSelectedCustomerId(e.target.value)
                  setFieldErrors((prev) => ({ ...prev, customerId: undefined }))
                }}
                error={fieldErrors.customerId}
                disabled={isSearchingCustomers || customers.length === 0}
              >
                {customers.length === 0 ? (
                  <option value="">
                    {isSearchingCustomers
                      ? 'Searching active Gift Club members...'
                      : 'No matching active customers found'}
                  </option>
                ) : (
                  customers.map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.full_name} ({customer.member_code} ·{' '}
                      {customer.mobile_number})
                    </option>
                  ))
                )}
              </FormInput>

              {!isSearchingCustomers && customers.length === 0 && (
                <p className="rounded-xl border border-[#D4AF37]/30 bg-white px-3.5 py-2 text-xs text-[#777777]">
                  No active Gift Club customer accounts found. Customers must
                  register via <span className="font-mono text-[#11121B]">/join</span>{' '}
                  and verify their email before bills can be stamped.
                </p>
              )}

              {selectedCustomer && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3.5 py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-[#11121B]">
                      {selectedCustomer.member_code}
                    </span>{' '}
                    · <span className="text-[#777777]">{selectedCustomer.email}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status="Active" />
                    {qrVerifiedMemberCode === selectedCustomer.member_code && (
                      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-semibold text-emerald-800">
                        QR Verified
                      </span>
                    )}
                    <span className="rounded-full bg-[#11121B] px-2.5 py-0.5 font-semibold text-[#D4AF37]">
                      {displayedSnapshot.activeStamps} Active Stamp
                      {displayedSnapshot.activeStamps === 1 ? '' : 's'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Bill Metadata */}
            <div className="grid gap-4 sm:grid-cols-3">
              <FormInput
                id="verify-bill-number"
                name="billNumber"
                label="Bill Number"
                value={billNumber}
                onChange={(e) => {
                  setBillNumber(e.target.value)
                  setFieldErrors((prev) => ({ ...prev, billNumber: undefined }))
                }}
                placeholder="DG-8850"
                error={fieldErrors.billNumber}
              />

              <FormInput
                id="verify-bill-date"
                name="billDate"
                label="Bill Date"
                type="date"
                max={getTodayDateString()}
                value={billDate}
                onChange={(e) => {
                  setBillDate(e.target.value)
                  setFieldErrors((prev) => ({ ...prev, billDate: undefined }))
                }}
                error={fieldErrors.billDate}
              />

              <FormInput
                id="verify-payment-method"
                name="paymentMethod"
                label="Payment Method"
                as="select"
                value={paymentMethod}
                onChange={(e) => {
                  setPaymentMethod(e.target.value)
                  setFieldErrors((prev) => ({ ...prev, paymentMethod: undefined }))
                }}
                error={fieldErrors.paymentMethod}
              >
                {ALLOWED_PAYMENT_METHODS.map((method) => (
                  <option key={method} value={method}>
                    {method.toUpperCase()}
                  </option>
                ))}
              </FormInput>
            </div>

            {/* Product Line Items */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[#11121B]">
                    Showroom Products
                  </h3>
                  <p className="text-xs text-[#777777]">
                    Authoritative pricing is enforced on the server from the
                    active product catalog.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleAddLineItem}
                  disabled={isLoadingProducts || products.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37] bg-[#FAF8F2] px-3 py-1.5 text-xs font-semibold text-[#11121B] hover:bg-[#f3eedf] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Product
                </button>
              </div>

              {fieldErrors.items && <ErrorMessage message={fieldErrors.items} />}

              {isLoadingProducts ? (
                <div className="flex items-center gap-2 py-4 text-xs text-[#777777]">
                  <LoadingSpinner size="sm" />
                  <span>Loading showroom catalog...</span>
                </div>
              ) : (
                <div className="space-y-3">
                  {lineItems.map((line, index) => {
                    const catalogProduct = productMap.get(line.productId)
                    return (
                      <div
                        key={line.lineKey}
                        className="rounded-xl border border-[#11121B]/10 bg-[#FAF8F2]/50 p-3.5"
                      >
                        <div className="grid gap-3 sm:grid-cols-12">
                          <div className="sm:col-span-6">
                            <FormInput
                              id={`item-product-${line.lineKey}`}
                              name={`product-${index}`}
                              label={`Product #${index + 1}`}
                              as="select"
                              value={line.productId}
                              onChange={(e) =>
                                handleProductSelect(line.lineKey, e.target.value)
                              }
                            >
                              {products.map((product) => (
                                <option key={product.id} value={product.id}>
                                  {product.name} ({product.sku}) ·{' '}
                                  {formatInr(product.price)} · Stock:{' '}
                                  {product.stock_quantity}
                                </option>
                              ))}
                            </FormInput>
                          </div>

                          <div className="sm:col-span-2">
                            <FormInput
                              id={`item-qty-${line.lineKey}`}
                              name={`qty-${index}`}
                              label="Qty"
                              type="number"
                              min="1"
                              step="1"
                              value={line.quantity}
                              onChange={(e) =>
                                handleLineChange(
                                  line.lineKey,
                                  'quantity',
                                  e.target.value
                                )
                              }
                            />
                          </div>

                          <div className="sm:col-span-3">
                            <FormInput
                              id={`item-price-${line.lineKey}`}
                              name={`unitPrice-${index}`}
                              label="Catalog Unit Price (₹)"
                              type="number"
                              min="0"
                              step="0.01"
                              value={
                                catalogProduct
                                  ? String(catalogProduct.price)
                                  : line.unitPrice
                              }
                              readOnly
                              disabled
                              hint="Server catalog price"
                            />
                          </div>

                          <div className="flex items-end justify-end sm:col-span-1">
                            {lineItems.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveLineItem(line.lineKey)}
                                aria-label={`Remove line item ${index + 1}`}
                                className="rounded-xl border border-red-200 bg-white p-2.5 text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Discount, Final Amount & Notes */}
            <div className="grid gap-4 sm:grid-cols-2">
              <FormInput
                id="verify-discount"
                name="discountAmount"
                label="Showroom Discount (₹)"
                type="number"
                min="0"
                step="0.01"
                value={discountAmount}
                onChange={(e) => {
                  setDiscountAmount(e.target.value)
                  setFieldErrors((prev) => ({
                    ...prev,
                    discountAmount: undefined,
                    finalAmount: undefined,
                  }))
                }}
                error={fieldErrors.discountAmount}
              />

              <FormInput
                id="verify-final-preview"
                name="finalBillAmount"
                label="Final Eligible Bill Amount (₹)"
                value={
                  Number.isFinite(livePreview.finalAmount)
                    ? formatInr(livePreview.finalAmount)
                    : 'Invalid'
                }
                readOnly
                disabled
                hint={`Subtotal ${formatInr(livePreview.subtotal)} − Discount ${formatInr(livePreview.discount || 0)}`}
                error={fieldErrors.finalAmount}
              />
            </div>

            <FormInput
              id="verify-notes"
              name="notes"
              label="Counter Verification Notes (Optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Showroom counter slip or tailoring reference"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#11121B]/10 bg-[#11121B] px-4 py-3 text-xs text-white">
              <div>
                <p className="text-[#FAF8F2]/80">Minimum Qualifying Bill</p>
                <p className="font-semibold text-[#D4AF37]">
                  {formatInr(MINIMUM_ELIGIBLE_BILL_INR)} = +1 Stamp
                </p>
              </div>
              <StatusBadge
                status={
                  livePreview.meetsMinimumBill
                    ? 'Eligible (+1 Stamp)'
                    : 'Below ₹1,000'
                }
              />
            </div>

            <button
              type="submit"
              disabled={
                isSubmitting ||
                isLoadingProducts ||
                !selectedCustomerId ||
                lineItems.length === 0
              }
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#D4AF37] bg-[#11121B] px-5 py-3 text-sm font-semibold text-[#D4AF37] transition-colors hover:bg-[#1d1f2e] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting && <LoadingSpinner size="sm" />}
              <span>Verify Purchase &amp; Issue Stamp</span>
            </button>
          </form>
        </section>

        {/* Recent & Pending Queue */}
        <section className="min-w-0 space-y-4 xl:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#11121B]">
                Recent &amp; Pending Purchase Log
              </h2>
              <p className="text-xs text-[#777777]">
                One stamp max per verified bill. Cancelling or refunding a
                verified bill automatically voids its stamp.
              </p>
            </div>
            <button
              type="button"
              onClick={loadInitialCatalogAndQueue}
              disabled={isLoadingPurchases}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#11121B]/15 bg-white px-3 py-1.5 text-xs font-medium text-[#11121B] hover:bg-[#FAF8F2]"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoadingPurchases ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </button>
          </div>

          <DataTable
            columns={columns}
            rows={purchases}
            emptyMessage={
              isLoadingPurchases
                ? 'Loading showroom purchases...'
                : 'No showroom purchases recorded yet.'
            }
            caption="Showroom purchase verification log"
          />
        </section>
      </div>

      {/* Atomic Verification Confirmation Modal */}
      <ConfirmationModal
        isOpen={confirmVerifyModalOpen}
        title={`Confirm verification for bill ${billNumber.trim().toUpperCase()}?`}
        subtitle="Atomic PostgreSQL Transaction"
        message={
          selectedCustomer
            ? `Verify ${lineItems.length} item line(s) for ${selectedCustomer.full_name} (${selectedCustomer.member_code}) with server-calculated net eligible total ${formatInr(livePreview.finalAmount)} and issue +1 Gift Club stamp?`
            : ''
        }
        confirmLabel="Confirm & Issue +1 Stamp"
        isLoading={isSubmitting}
        onConfirm={handleExecuteVerification}
        onClose={() => !isSubmitting && setConfirmVerifyModalOpen(false)}
      />

      {/* Pending Bill Verification Modal */}
      <ConfirmationModal
        isOpen={Boolean(pendingActionRow)}
        title={`Verify pending bill ${pendingActionRow?.bill_number ?? ''}?`}
        subtitle="Server status & INR 1,000 check"
        message={
          pendingActionRow
            ? `Verify bill ${pendingActionRow.bill_number} for ${pendingActionRow.customer?.full_name ?? 'customer'} (${formatInr(pendingActionRow.total_amount)}). ${
                Number(pendingActionRow.total_amount) >= MINIMUM_ELIGIBLE_BILL_INR
                  ? 'This will issue +1 stamp and recalculate milestone rewards.'
                  : 'Amount is below ₹1,000.00 so no stamp will be issued.'
              }`
            : ''
        }
        confirmLabel="Verify Bill"
        isLoading={isQueueActionLoading}
        onConfirm={handleVerifyQueuedBill}
        onClose={() => !isQueueActionLoading && setPendingActionRow(null)}
      />

      {/* Refund / Cancel Reversal Modal */}
      <ConfirmationModal
        isOpen={Boolean(reversalTarget)}
        variant="danger"
        title={`Reverse bill ${reversalTarget?.bill_number ?? ''}?`}
        subtitle="Refunded or cancelled bills cannot earn or keep stamps"
        message={
          reversalTarget
            ? `Mark bill ${reversalTarget.bill_number} as "${reversalStatus}"? Stock will be restored and any linked active stamp will be voided automatically.`
            : ''
        }
        confirmLabel={`Confirm ${reversalStatus}`}
        isLoading={isQueueActionLoading}
        onConfirm={handleReverseQueuedBill}
        onClose={() => !isQueueActionLoading && setReversalTarget(null)}
      />

      {/* Customer Identification QR Scanner */}
      <QrScannerModal
        isOpen={customerScannerOpen}
        title="Scan Customer Identification QR"
        subtitle="Verify member pass before billing"
        placeholder="STYLESTAMP:ID:DGC-... or DGC-..."
        submitLabel="Identify Customer"
        onScan={handleCustomerQrScan}
        onClose={() => setCustomerScannerOpen(false)}
      />
    </div>
  )
}
