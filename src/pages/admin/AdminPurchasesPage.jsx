import { useState } from 'react'
import { Eye } from 'lucide-react'
import AdminNoticeBanner from '../../components/admin/AdminNoticeBanner'
import StatusBadge from '../../components/admin/StatusBadge'
import DataTable from '../../components/common/DataTable'
import Modal from '../../components/common/Modal'
import { ADMIN_PURCHASES } from '../../data/adminMockData'

export default function AdminPurchasesPage() {
  const [statusFilter, setStatusFilter] = useState('All')
  const [selectedPurchase, setSelectedPurchase] = useState(null)

  const filteredPurchases = ADMIN_PURCHASES.filter((item) =>
    statusFilter === 'All' ? true : item.verificationStatus === statusFilter
  )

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
    { key: 'items', header: 'Items Purchased' },
    { key: 'date', header: 'Date', nowrap: true },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      nowrap: true,
      render: (row) => (
        <span className="font-semibold tabular-nums text-[#11121B]">
          {row.amount}
        </span>
      ),
    },
    {
      key: 'verificationStatus',
      header: 'Status',
      nowrap: true,
      render: (row) => <StatusBadge status={row.verificationStatus} />,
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
            Track showroom purchase bills and issued Gift Club Passport stamps.
          </p>
        </div>

        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-label="Filter purchases"
        >
          {['All', 'Verified', 'Pending'].map((status) => (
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
      </div>

      <AdminNoticeBanner />

      <DataTable
        columns={columns}
        rows={filteredPurchases}
        caption="Showroom purchase history"
      />

      <Modal
        isOpen={Boolean(selectedPurchase)}
        title={`Bill ${selectedPurchase?.receiptNumber ?? ''}`}
        subtitle={`Recorded ${selectedPurchase?.date ?? ''}`}
        onClose={() => setSelectedPurchase(null)}
      >
        {selectedPurchase && (
          <dl className="space-y-3 text-sm">
            <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-[#777777]">Customer</dt>
              <dd className="break-words font-medium text-[#11121B]">
                {selectedPurchase.customerName} ({selectedPurchase.customerId})
              </dd>
            </div>
            <div className="rounded-xl bg-[#FAF8F2] p-3">
              <dt className="text-xs text-[#777777]">Items</dt>
              <dd className="mt-1 break-words font-medium text-[#11121B]">
                {selectedPurchase.items}
              </dd>
            </div>
            <div className="flex flex-col gap-1 rounded-xl bg-[#FAF8F2] p-3 sm:flex-row sm:items-center sm:justify-between">
              <dt className="text-[#777777]">Total Amount</dt>
              <dd className="font-semibold text-[#11121B]">
                {selectedPurchase.amount}
              </dd>
            </div>
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-[#777777]">
                Stamps: +{selectedPurchase.stampsAwarded}
              </span>
              <StatusBadge status={selectedPurchase.verificationStatus} />
            </div>
          </dl>
        )}
      </Modal>
    </div>
  )
}
